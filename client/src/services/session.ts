import axios, { type InternalAxiosRequestConfig } from 'axios';
import { z } from 'zod';
import { API_URL } from './api';

export const userSchema = z.object({ id: z.uuid(), fullName: z.string(), email: z.string().nullable(), phone: z.string().nullable(), roleCode: z.enum(['CUSTOMER', 'STAFF', 'ADMIN']), emailVerified: z.boolean(), phoneVerified: z.boolean(), googleLinked: z.boolean(), hasPassword: z.boolean() });
const sessionSchema = z.object({ data: z.object({ user: userSchema, accessToken: z.string().min(30), expiresAt: z.iso.datetime() }) });
export type SessionUser = z.infer<typeof userSchema>;
interface SessionState { user: SessionUser | null; accessToken: string | null; expiresAt: string | null; loading: boolean }
let state: SessionState = { user: null, accessToken: null, expiresAt: null, loading: true };
const listeners = new Set<() => void>();
export const sessionSnapshot = () => state;
export const subscribeSession = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function update(next: SessionState) { state = next; for (const listener of listeners) listener(); }
function clear() { update({ user: null, accessToken: null, expiresAt: null, loading: false }); }
const transport = axios.create({ baseURL: API_URL, withCredentials: true, timeout: 15000, headers: { Accept: 'application/json' } });
export const authenticatedApi = axios.create({ baseURL: API_URL, withCredentials: true, timeout: 15000 });
let refreshFlight: Promise<void> | null = null;
let restoreFlight: Promise<void> | null = null;
const csrfSchema = z.object({ data: z.object({ csrfToken: z.string().min(30).max(256) }) });
export async function csrfHeaders() {
  const result = await transport.get<unknown>('/auth/csrf');
  return { 'X-CSRF-Token': csrfSchema.parse(result.data).data.csrfToken };
}
async function post(path: string, body: unknown = {}) { return transport.post<unknown>(path, body, { headers: await csrfHeaders() }); }
function acceptSession(data: unknown) {
  const session = sessionSchema.parse(data).data;
  update({ ...session, loading: false });
}
// Shared browser cookie + Web Locks serialize rotation across tabs. Tokens remain in memory.
export function refreshSession(): Promise<void> {
  if (refreshFlight) return refreshFlight;
  const work = async () => {
    try { acceptSession((await post('/auth/refresh')).data); }
    catch (error) { clear(); throw error; }
  };
  const operation = typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('maison-doree.refresh', work) : work();
  const flight = operation.then(() => {}).finally(() => { refreshFlight = null; });
  refreshFlight = flight;
  return flight;
}
export function restoreSession() { restoreFlight ??= refreshSession().catch(() => { /* Anonymous/expired cookie is normal on first visit. */ }); return restoreFlight; }
authenticatedApi.interceptors.request.use(config => { if (state.accessToken) config.headers.Authorization = `Bearer ${state.accessToken}`; return config; });
authenticatedApi.interceptors.response.use(response => response, async (error: unknown) => {
  if (axios.isAxiosError(error) && error.response?.status === 401 && error.config && state.accessToken) {
    const config = error.config as InternalAxiosRequestConfig & { sessionRetried?: boolean };
    if (!config.sessionRetried) { config.sessionRetried = true; await refreshSession(); return authenticatedApi.request(config); }
  }
  throw error;
});
export async function login(input: { identifier: string; password: string }) { acceptSession((await post('/auth/login', input)).data); }
export async function refreshUserProfile() {
  const userId = state.user?.id;
  if (!userId) return;
  const response = await authenticatedApi.get<unknown>('/auth/me');
  const user = z.object({ data: userSchema }).parse(response.data).data;
  if (state.user?.id === userId && user.id === userId) update({ ...state, user });
}
export async function logout(all = false) {
  const headers = await csrfHeaders();
  if (all) await authenticatedApi.post('/auth/logout-all', {}, { headers });
  else await transport.post('/auth/logout', {}, { headers });
  clear();
  if (typeof BroadcastChannel !== 'undefined') { const channel = new BroadcastChannel('maison-doree.session'); channel.postMessage('logout'); channel.close(); }
}
export async function googleLogin(password?: string) {
  const headers = await csrfHeaders();
  const result = password === undefined ? await transport.post('/auth/google/start', {}, { headers })
    : await authenticatedApi.post('/auth/google/link/start', { password }, { headers });
  const url = z.object({ data: z.object({ authorizationUrl: z.url().refine(value => { const u = new URL(value); return u.protocol === 'https:' && u.hostname === 'accounts.google.com' && u.pathname === '/o/oauth2/v2/auth'; }) }) }).parse(result.data).data.authorizationUrl;
  window.location.assign(url);
}
const resetReceiptSchema = z.object({ challengeId: z.uuid(), verificationToken: z.string().min(30), expiresAt: z.iso.datetime(), resendAfter: z.iso.datetime(), message: z.string() });
export type ResetReceipt = z.infer<typeof resetReceiptSchema>;
let resetGrant: string | null = null;
export const readResetGrant = () => resetGrant;
export async function requestPasswordReset(email: string) {
  resetGrant = null;
  return z.object({ data: resetReceiptSchema }).parse((await post('/auth/password/request', { email })).data).data;
}
export async function verifyPasswordReset(receipt: ResetReceipt, code: string) {
  const result = await post('/auth/password/verify', { challengeId: receipt.challengeId, verificationToken: receipt.verificationToken, code });
  resetGrant = z.object({ data: z.object({ grant: z.string().regex(/^[\w-]{43}$/) }) }).parse(result.data).data.grant;
}
export async function finishPasswordReset(password: string, confirmPassword: string) {
  await post('/auth/password/reset', { grant: resetGrant, password, confirmPassword });
  resetGrant = null;
  clear();
  if (typeof BroadcastChannel !== 'undefined') { const channel = new BroadcastChannel('maison-doree.session'); channel.postMessage('logout'); channel.close(); }
}
export function listenForLogout() {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const channel = new BroadcastChannel('maison-doree.session');
  channel.onmessage = event => { if (event.data === 'logout') clear(); };
  return () => channel.close();
}
