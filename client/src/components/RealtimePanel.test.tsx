import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { io } from 'socket.io-client';
import { RealtimePanel } from './RealtimePanel';
import { useSession } from '../hooks/useSession';
import { refreshSession } from '../services/session';
vi.mock('socket.io-client', () => ({ io: vi.fn() }));
vi.mock('../hooks/useSession', () => ({ useSession: vi.fn() }));
vi.mock('../services/session', () => ({ refreshSession: vi.fn() }));
const id = 'a1111111-1111-4111-8111-111111111111', order = 'b1111111-1111-4111-8111-111111111111';
const event = { eventId: id, type: 'ORDER_CHANGED', entityId: order, status: 'CONFIRMED', version: 2 };
let handlers: Record<string, (...args: unknown[]) => void>, socket: { connected: boolean; on: ReturnType<typeof vi.fn>; emit: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; removeAllListeners: ReturnType<typeof vi.fn> };
beforeEach(() => {
  vi.clearAllMocks(); handlers = {};
  socket = { connected: false, on: vi.fn((key, fn) => { handlers[key] = fn; }), emit: vi.fn((_key, _value, ack) => { if (typeof ack === 'function') ack({ ok: true }); }), connect: vi.fn(), disconnect: vi.fn(), removeAllListeners: vi.fn() };
  vi.mocked(io).mockReturnValue(socket as unknown as ReturnType<typeof io>);
  vi.mocked(useSession).mockReturnValue({ user: { id, roleCode: 'CUSTOMER' }, accessToken: 'fixture-token-memory-only-for-component-test', expiresAt: null, loading: false } as ReturnType<typeof useSession>);
  vi.mocked(refreshSession).mockResolvedValue(undefined);
});
function show() { const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } }), invalidate = vi.spyOn(cache, 'invalidateQueries'); return { ...render(<QueryClientProvider client={cache}><MemoryRouter initialEntries={[`/tai-khoan/don-hang/${order}`]}><RealtimePanel /></MemoryRouter></QueryClientProvider>), invalidate }; }
describe('realtime UI connection lifecycle (logic fixtures only)', () => {
  it('never opens a socket for an anonymous user', () => { vi.mocked(useSession).mockReturnValue({ user: null, accessToken: null, expiresAt: null, loading: false }); show(); expect(io).not.toHaveBeenCalled(); });
  it('passes JWT via auth memory only, not URL/query/Web Storage', () => {
    const store = vi.spyOn(Storage.prototype, 'setItem'); show(); const options = vi.mocked(io).mock.calls[0]![1]; expect(options).toMatchObject({ path: '/api/v1/socket.io', auth: { accessToken: 'fixture-token-memory-only-for-component-test' }, autoConnect: false }); expect(options).not.toHaveProperty('query'); expect(store).not.toHaveBeenCalled();
  });
  it('reconnect refreshes API caches and subscribes only the current typed route', async () => {
    const { invalidate } = show(); await act(async () => { handlers.connect!(); }); expect(screen.getByText('Đã kết nối cập nhật trực tiếp.')).toBeVisible(); expect(invalidate).toHaveBeenCalledTimes(5); expect(socket.emit).toHaveBeenCalledWith('rt:subscribe', { kind: 'order', id: order }, expect.any(Function));
    await act(async () => { handlers.disconnect!('transport close'); handlers.connect!(); }); expect(invalidate).toHaveBeenCalledTimes(10);
  });
  it('invalidates SQL reads once per new version, ignores duplicate/late event and allows dismissing notice', async () => {
    const { invalidate } = show(); await act(async () => { handlers['rt:event']!(event); handlers['rt:event']!(event); handlers['rt:event']!({ ...event, eventId: order, version: 1 }); });
    expect(invalidate).toHaveBeenCalledTimes(2); expect(screen.getByText('Đơn hàng vừa được cập nhật.')).toBeVisible(); expect(screen.getByRole('link', { name: 'Xem cập nhật' })).toHaveAttribute('href', `/tai-khoan/don-hang/${order}`);
    await userEvent.click(screen.getByRole('button', { name: 'Đóng thông báo cập nhật' })); expect(screen.queryByText('Đơn hàng vừa được cập nhật.')).not.toBeInTheDocument();
  });
  it('displays polling fallback on network loss without any mutation', async () => { show(); await act(async () => { handlers.disconnect!('transport close'); }); expect(screen.getByText(/vẫn cập nhật định kỳ 15 giây/)).toBeVisible(); expect(refreshSession).not.toHaveBeenCalled(); });
  it('requests one shared refresh when server rejects the session', async () => { vi.mocked(refreshSession).mockReturnValue(new Promise(() => {})); show(); await act(async () => { handlers.connect_error!({ data: { code: 'SESSION_INVALID' } }); handlers.connect_error!({ data: { code: 'SESSION_INVALID' } }); }); expect(refreshSession).toHaveBeenCalledTimes(1); });
  it('never renders an unexpected sensitive payload', async () => { const { invalidate } = show(); await act(async () => { handlers['rt:event']!({ ...event, email: 'private@example.invalid' }); }); expect(invalidate).not.toHaveBeenCalled(); expect(screen.queryByText('private@example.invalid')).not.toBeInTheDocument(); });
  it('disconnects and removes listeners on unmount', async () => { const view = show(); view.unmount(); await waitFor(() => expect(socket.disconnect).toHaveBeenCalledTimes(1)); expect(socket.removeAllListeners).toHaveBeenCalledTimes(1); });
});
