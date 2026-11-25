'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { localAdapter, type Command } from '@/lib/adapter';
import { scopeState } from '@/lib/domain';
import { seed } from '@/lib/seed';
import type { Session, State } from '@/lib/types';
interface Store {
  state: State;
  all: State;
  session: Session | null;
  ready: boolean;
  error: string;
  toast: string;
  login: (s: Session) => void;
  logout: () => void;
  switchAccount: (id: string) => void;
  change: (c: Command) => Promise<void>;
  notify: (s: string) => void;
  reset: () => Promise<void>;
  retry: () => void;
}
const Context = createContext<Store | null>(null);
export function Provider({ children }: { children: ReactNode }) {
  const [all, setAll] = useState<State>(seed),
    [session, setSession] = useState<Session | null>(null),
    [ready, setReady] = useState(false),
    [error, setError] = useState(''),
    [toast, setToast] = useState(''),
    [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    localAdapter
      .load()
      .then((data) => {
        if (!active) return;
        setAll(data);
        const raw = sessionStorage.getItem('rental-preview-session');
        if (raw) {
          try {
            const saved = JSON.parse(raw) as Session;
            if (
              data.accounts.some((a) => a.id === saved.accountId) ||
              saved.role === 'Platform admin'
            )
              setSession(saved);
          } catch {
            sessionStorage.removeItem('rental-preview-session');
          }
        }
        setError('');
      })
      .catch((e) => setError(e.message))
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, [version]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  function login(s: Session) {
    sessionStorage.setItem('rental-preview-session', JSON.stringify(s));
    setSession(s);
  }
  function logout() {
    sessionStorage.removeItem('rental-preview-session');
    setSession(null);
  }
  async function change(c: Command) {
    if (!session) throw new Error('Your preview session has ended. Reopen the preview.');
    const next = await localAdapter.commit(all, session, c);
    setAll(next);
    setToast('Saved in the frontend preview.');
  }
  async function reset() {
    const next = await localAdapter.reset();
    setAll(next);
    setError('');
    setReady(true);
    login({ accountId: 'ac-1', role: 'Landlord' });
    setToast('Sample workspace restored.');
  }
  const state = session ? scopeState(all, session) : seed();
  return (
    <Context.Provider
      value={{
        state,
        all,
        session,
        ready,
        error,
        toast,
        login,
        logout,
        switchAccount: (id) =>
          login({
            accountId: id,
            role:
              session?.role === 'Platform admin'
                ? 'Platform admin'
                : session?.role === 'Tenant' && all.tenants.some((t) => t.accountId === id)
                  ? 'Tenant'
                  : 'Landlord',
            tenantId: all.tenants.find((t) => t.accountId === id)?.id,
          }),
        change,
        notify: setToast,
        reset,
        retry: () => setVersion((v) => v + 1),
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useStore() {
  const value = useContext(Context);
  if (!value) throw new Error('Provider missing');
  return value;
}
