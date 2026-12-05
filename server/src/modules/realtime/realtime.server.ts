import type { Server as HttpServer } from 'node:http';
import { decodeJwt } from 'jose';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { getPrismaClient } from '../../config/prisma.js';
import type { AuthDatabase } from '../auth/auth.types.js';
import { createSessionService, type SessionService } from '../session/session.service.js';
import type { SessionActor } from '../session/session.types.js';
import { subscriptionSchema, type RealtimeEvent } from './realtime.contract.js';
import { createRealtimeOutbox } from './realtime.outbox.js';

interface SocketData { token: string; actor: SessionActor; expiry: number; until: number; count: number }
type Client = Socket<Record<string, (...args: unknown[]) => void>, Record<string, (...args: unknown[]) => void>, Record<string, never>, SocketData>;
export function createRealtimeServer(http: HttpServer, options: { db?: AuthDatabase; session?: SessionService; now?: () => Date; aggregateIds?: string[]; autoStart?: boolean; heartbeatMs?: number } = {}) {
  if (Object.keys(options).length && env.NODE_ENV !== 'test') throw new Error('Realtime server injection requires NODE_ENV=test.');
  const db = () => options.db ?? getPrismaClient(), session = options.session ?? createSessionService();
  const io = new Server<Record<string, (...args: unknown[]) => void>, Record<string, (...args: unknown[]) => void>, Record<string, never>, SocketData>(http, { path: '/api/v1/socket.io', serveClient: false, maxHttpBufferSize: 4096, cors: { origin: env.WEB_ORIGIN, credentials: true }, allowRequest: (req, done) => done(null, req.headers.origin === env.WEB_ORIGIN), pingInterval: 10000, pingTimeout: 10000 });
  const budgets = new Map<string, { count: number; until: number }>();
  function deny() { const e = new Error('SESSION_INVALID') as Error & { data: object }; e.data = { code: 'SESSION_INVALID' }; return e; }
  async function validate(socket: Client) {
    const current = await session.authenticate(socket.data.token);
    if (current.user.id !== socket.data.actor.user.id || current.user.roleCode !== socket.data.actor.user.roleCode || current.familyId !== socket.data.actor.familyId) throw deny();
    socket.data.actor = current; return current;
  }
  async function canRead(actor: SessionActor, kind: 'order' | 'booking', id: string) {
    return db().$transaction(async tx => {
      const row = kind === 'order' ? await tx.order.findUnique({ where: { id }, select: { customerId: true } }) : await tx.reservation.findUnique({ where: { id }, select: { customerId: true } });
      return Boolean(row && (actor.user.roleCode !== 'CUSTOMER' || row.customerId?.toLowerCase() === actor.user.id.toLowerCase()));
    });
  }
  io.use(async (socket, next) => {
    try {
      if (socket.handshake.headers.origin !== env.WEB_ORIGIN || io.engine.clientsCount > 1000) throw deny();
      const ip = socket.handshake.address, at = Date.now();
      for (const [key, v] of budgets) if (v.until <= at) budgets.delete(key);
      if (!budgets.has(ip) && budgets.size >= 10000) throw deny();
      const budget = budgets.get(ip) ?? { count: 0, until: at + 60000 }; budgets.set(ip, budget); if (++budget.count > 60) throw deny();
      const { accessToken } = z.object({ accessToken: z.string().min(30).max(4096) }).strict().parse(socket.handshake.auth);
      const actor = await session.authenticate(accessToken), expiry = z.number().int().parse(decodeJwt(accessToken).exp) * 1000;
      socket.data = { token: accessToken, actor, expiry, count: 0, until: at + 60000 }; next();
    } catch { next(deny()); }
  });
  io.on('connection', socket => {
    const user = socket.data.actor.user;
    if ([...io.sockets.sockets.values()].filter(s => s.data.actor?.user.id === user.id).length > 4) { socket.disconnect(true); return; }
    void socket.join(`user:${user.id.toLowerCase()}`);
    if (user.roleCode !== 'CUSTOMER') void socket.join('role:staff');
    if (user.roleCode === 'ADMIN') void socket.join('role:admin');
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(1, socket.data.expiry - Date.now())); expiry.unref(); socket.on('disconnect', () => clearTimeout(expiry));
    socket.use(async ([name], next) => {
      const at = Date.now(); if (at >= socket.data.until) { socket.data.count = 0; socket.data.until = at + 60000; }
      if (++socket.data.count > 60 || !['rt:subscribe', 'rt:unsubscribe'].includes(name)) { socket.disconnect(true); return; }
      try { await validate(socket); next(); } catch { socket.disconnect(true); }
    });
    socket.on('rt:subscribe', async (raw, callback) => {
      const ack = typeof callback === 'function' ? callback as (result: object) => void : () => {};
      try { const input = subscriptionSchema.parse(raw); if (socket.rooms.size >= 24 || !await canRead(socket.data.actor, input.kind, input.id)) { ack({ ok: false, code: 'REALTIME_FORBIDDEN' }); return; } await socket.join(`${input.kind}:${input.id}`); ack({ ok: true }); }
      catch { ack({ ok: false, code: 'REALTIME_FORBIDDEN' }); }
    });
    socket.on('rt:unsubscribe', async (raw, callback) => {
      const input = subscriptionSchema.safeParse(raw); if (input.success) await socket.leave(`${input.data.kind}:${input.data.id}`);
      if (typeof callback === 'function') callback({ ok: input.success });
    });
  });
  async function publish(event: RealtimeEvent) {
    const source = await db().$transaction(async tx => {
      if (event.type === 'ORDER_CHANGED') return tx.order.findUnique({ where: { id: event.entityId }, select: { customerId: true, version: true, status: true } });
      if (event.type === 'RESERVATION_CHANGED') return tx.reservation.findUnique({ where: { id: event.entityId }, select: { customerId: true, version: true, status: true } });
      const payment = await tx.payment.findUnique({ where: { id: event.entityId }, select: { orderId: true, version: true, status: true, order: { select: { customerId: true } } } });
      if (!payment || payment.orderId.toLowerCase() !== event.orderId) return null;
      return { ...payment, customerId: payment.order.customerId };
    });
    if (!source) throw new Error('REALTIME_ENTITY_MISSING');
    if (source.version > event.version) return; // Superseded durable event; reconnect also syncs current SQL.
    if (source.version !== event.version || source.status !== event.status) throw new Error('REALTIME_ENTITY_STALE');
    const kind = event.type === 'RESERVATION_CHANGED' ? 'booking' : 'order', id = event.orderId ?? event.entityId;
    for (const socket of io.sockets.sockets.values()) {
      const candidate = socket.data.actor.user;
      if (candidate.roleCode === 'CUSTOMER' && candidate.id.toLowerCase() !== source.customerId?.toLowerCase() && !socket.rooms.has(`${kind}:${id}`)) continue;
      try {
        const actor = await validate(socket);
        if (actor.user.roleCode === 'CUSTOMER' && actor.user.id.toLowerCase() !== source.customerId?.toLowerCase()) { await socket.leave(`${kind}:${id}`); continue; }
        socket.emit('rt:event', event);
      } catch { socket.disconnect(true); }
    }
  }
  const outbox = createRealtimeOutbox(publish, { ...(options.db ? { db: options.db } : {}), ...(options.now ? { now: options.now } : {}), ...(options.aggregateIds ? { aggregateIds: options.aggregateIds } : {}) });
  let stopped = false, flight: Promise<unknown> | undefined, checking = false;
  function tick() { if (stopped || flight) return; flight = outbox.drain().catch(() => { process.stderr.write('REALTIME_BATCH_RETRY\n'); }).finally(() => { flight = undefined; }); }
  const poll = setInterval(() => { if (options.autoStart !== false) tick(); }, 1000); poll.unref();
  const heartbeat = setInterval(() => { if (checking || stopped) return; checking = true; void Promise.all([...io.sockets.sockets.values()].map(async socket => { try { await validate(socket); } catch { socket.disconnect(true); } })).finally(() => { checking = false; }); }, options.heartbeatMs ?? 5000); heartbeat.unref();
  if (options.autoStart !== false) tick();
  return { io, drain: outbox.drain, async close() { stopped = true; clearInterval(poll); clearInterval(heartbeat); await flight; await new Promise<void>(resolve => io.close(() => resolve())); } };
}
