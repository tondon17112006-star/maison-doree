import { useEffect, useSyncExternalStore } from 'react';
import { listenForLogout, refreshSession, restoreSession, sessionSnapshot, subscribeSession } from '../services/session';

export function useSession() { return useSyncExternalStore(subscribeSession, sessionSnapshot, sessionSnapshot); }
export function SessionLifecycle() {
  const session = useSession();
  useEffect(() => { void restoreSession(); return listenForLogout(); }, []);
  useEffect(() => {
    if (!session.expiresAt || !session.user) return;
    const refresh = () => { void refreshSession().catch(() => {}); };
    const delay = Math.max(1000, Date.parse(session.expiresAt) - Date.now() - 30000);
    const timer = window.setTimeout(refresh, delay);
    const onFocus = () => { if (Date.parse(session.expiresAt!) - Date.now() < 60000) refresh(); };
    window.addEventListener('focus', onFocus);
    return () => { window.clearTimeout(timer); window.removeEventListener('focus', onFocus); };
  }, [session.expiresAt, session.user]);
  return null;
}
