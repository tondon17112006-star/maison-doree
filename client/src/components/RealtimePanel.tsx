import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { useSession } from '../hooks/useSession';
import { refreshSession } from '../services/session';
import { API_URL } from '../services/api';
import { createEventGate, realtimeQueryKeys, realtimeTarget, type RealtimeEvent } from '../services/realtime-events';
import '../styles/realtime.css';

export function RealtimePanel() {
  const session = useSession();
  if (!session.user || !session.accessToken) return null;
  return <RealtimeSession key={`${session.user.id}:${session.user.roleCode}`} accessToken={session.accessToken} role={session.user.roleCode} />;
}
function RealtimeSession({ accessToken, role }: { accessToken: string; role: 'CUSTOMER' | 'STAFF' | 'ADMIN' }) {
  const cache = useQueryClient(), { pathname } = useLocation();
  const [connection, setConnection] = useState<'connecting' | 'live' | 'polling'>('connecting'), [notice, setNotice] = useState<RealtimeEvent | null>(null), [denied, setDenied] = useState(false);
  const socketRef = useRef<Socket | null>(null), gate = useRef(createEventGate()), target = useRef(realtimeTarget(pathname)); target.current = realtimeTarget(pathname);
  useEffect(() => {
    let active = true, refreshing = false;
    setConnection('connecting');
    const base = new URL(API_URL, window.location.origin);
    const socket = io(base.origin, { path: `${base.pathname.replace(/\/$/, '')}/socket.io`, auth: { accessToken }, autoConnect: false, withCredentials: true, reconnectionDelay: 1000, reconnectionDelayMax: 10000 });
    socketRef.current = socket;
    const sync = (event?: RealtimeEvent) => { for (const queryKey of realtimeQueryKeys(event)) void cache.invalidateQueries({ queryKey }); };
    const renew = () => { if (refreshing || !active) return; refreshing = true; void refreshSession().catch(() => {}).finally(() => { refreshing = false; }); };
    const subscribe = () => { if (target.current) socket.emit('rt:subscribe', target.current, (ack: { ok?: boolean }) => { if (active) setDenied(!ack?.ok); }); };
    socket.on('connect', () => { if (!active) return; setConnection('live'); setDenied(false); sync(); subscribe(); });
    socket.on('disconnect', reason => { if (!active) return; setConnection('polling'); if (reason === 'io server disconnect') renew(); });
    socket.on('connect_error', (error: Error & { data?: { code?: string } }) => { if (!active) return; setConnection('polling'); if (error.data?.code === 'SESSION_INVALID') renew(); });
    socket.on('rt:event', raw => { if (!active) return; const event = gate.current.accept(raw); if (!event) return; sync(event); setNotice(event); });
    socket.connect();
    return () => { active = false; socket.removeAllListeners(); socket.disconnect(); if (socketRef.current === socket) socketRef.current = null; };
  }, [accessToken, role, cache]);
  useEffect(() => {
    const socket = socketRef.current, current = realtimeTarget(pathname);
    if (socket?.connected && current) socket.emit('rt:subscribe', current, (ack: { ok?: boolean }) => setDenied(!ack?.ok));
    return () => { if (socket?.connected && current) socket.emit('rt:unsubscribe', current); };
  }, [pathname]);
  const staff = role !== 'CUSTOMER', booking = notice?.type === 'RESERVATION_CHANGED';
  const destination = notice ? `/${staff ? 'nhan-vien' : 'tai-khoan'}/${booking ? 'dat-ban' : 'don-hang'}/${notice.orderId ?? notice.entityId}` : '';
  const message = notice ? staff && notice.version === 1 && notice.type !== 'PAYMENT_CHANGED' ? booking ? 'Có yêu cầu đặt bàn mới.' : 'Có đơn hàng mới.' : booking ? 'Đặt bàn vừa được cập nhật.' : notice.type === 'PAYMENT_CHANGED' ? 'Trạng thái thanh toán vừa được cập nhật.' : 'Đơn hàng vừa được cập nhật.' : '';
  return <aside className="realtime-panel container" aria-label="Cập nhật trực tiếp"><p role="status" aria-live="polite" className={`realtime-connection realtime-${connection}`}>{connection === 'live' ? 'Đã kết nối cập nhật trực tiếp.' : connection === 'connecting' ? 'Đang kết nối cập nhật trực tiếp…' : 'Mất kết nối trực tiếp. Đơn hàng và đặt bàn vẫn cập nhật định kỳ 15 giây.'}</p>{denied && <p role="alert">Không có quyền theo dõi mục này. Vui lòng kiểm tra lại đường dẫn.</p>}{notice && <div className="realtime-message" role="status" aria-live="polite"><p>{message}</p><Link to={destination}>Xem cập nhật</Link><button type="button" onClick={() => setNotice(null)} aria-label="Đóng thông báo cập nhật">Đóng</button></div>}</aside>;
}
