import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, loadToken, setToken, User } from './api';

type Ctx = {
  user: User | null; ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  setUser: (u: User) => void;
};
const AuthContext = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setUser(await api<User>('/me'));
    } catch {
      await setToken(null);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    (async () => {
      if (await loadToken()) await refresh();
      setReady(true);
    })();
  }, [refresh]);

  const done = async (r: { token: string; user: User }) => {
    await setToken(r.token);
    setUser(r.user);
  };
  const value: Ctx = {
    user, ready, refresh, setUser,
    signIn: async (email, password) => done(await api('/auth/login', { body: { email, password } })),
    signUp: async (name, email, password) => done(await api('/auth/register', { body: { name, email, password } })),
    signOut: async () => { await setToken(null); setUser(null); },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const c = useContext(AuthContext);
  if (!c) throw new Error('useAuth must be inside AuthProvider');
  return c;
}
