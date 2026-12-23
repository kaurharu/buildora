// Keeps the signed-in user for the whole app. The token lives in localStorage (System Design 6.2).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, onSessionEnded, tokenStore } from '../api/client.js';
import * as copies from '../offline/copies.js';
import { turnOff as stopPush } from '../push/push.js';
import { isLimited } from '../config/access.js';
import { rememberDoor } from './doors.js';

const USER_KEY = 'buildora.user';
const AuthContext = createContext(null);

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY));
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (tokenStore.get() ? readStoredUser() : null));

  const saveSession = useCallback((token, nextUser) => {
    tokenStore.set(token);
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    rememberDoor(nextUser);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    stopPush().catch(() => {}); // the next person on this device must not see messages for this one
    tokenStore.clear();
    localStorage.removeItem(USER_KEY);
    copies.clear(); // what waits to be sent stays, until this person signs in here again
    setUser(null);
  }, []);

  // Any 401 from the API (expired token, suspended business...) signs the user out
  useEffect(() => onSessionEnded(logout), [logout]);

  // Three doors, one login: the server checks that the person really has the role behind the door
  const signIn = useCallback(
    async (path, body) => {
      const { token, user: u } = await api(path, { method: 'POST', auth: false, body });
      if (tokenStore.get()) logout(); // someone was still signed in through another door
      saveSession(token, u);
      return u;
    },
    [saveSession, logout],
  );
  const login = useCallback(({ email, password, category }) => signIn('/api/v1/auth/login', { email, password, category }), [signIn]);
  const clientLogin = useCallback(({ email, password, code }) => signIn('/api/v1/auth/client/login', { email, password, code }), [signIn]);
  const adminLogin = useCallback(({ email, password }) => signIn('/api/v1/auth/admin/login', { email, password }), [signIn]);

  const changePassword = useCallback(
    async ({ currentPassword, newPassword }) => {
      const { token } = await api('/api/v1/auth/change-password', {
        method: 'POST', body: { currentPassword, newPassword },
      });
      tokenStore.set(token);
      const { user: fresh } = await api('/api/v1/auth/me');
      saveSession(token, fresh);
      return fresh;
    },
    [saveSession],
  );

  // One login, several businesses and roles (A5): a new token for the other one
  const switchWorkspace = useCallback(
    async (tenantId, asClient = false) => {
      const { token, user: u } = await api('/api/v1/auth/switch-workspace', { method: 'POST', body: { tenantId, asClient } });
      saveSession(token, u);
    },
    [saveSession],
  );

  // The employer can change the ticks of an Admin or supervisor at any time: ask again when the app opens or comes back
  const limited = isLimited(user) && !user.mustChangePassword;
  useEffect(() => {
    if (!limited) return undefined;
    const refresh = async () => {
      const token = tokenStore.get();
      if (document.visibilityState === 'hidden' || !token) return;
      const fresh = await api('/api/v1/auth/me').catch(() => null); // no internet: what we know stays
      if (fresh?.user && tokenStore.get() === token) saveSession(token, fresh.user);
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [limited, user?.id, user?.tenant?.id, user?.role, saveSession]);

  // All tabs of the browser share one session. After a switch or a log out in one tab, the others follow,
  // so nobody writes something into the wrong business.
  useEffect(() => {
    const follow = (e) => { if (e.key === USER_KEY || e.key === null) setUser(tokenStore.get() ? readStoredUser() : null); };
    window.addEventListener('storage', follow);
    return () => window.removeEventListener('storage', follow);
  }, []);

  const signOut = useCallback(async () => {
    await stopPush().catch(() => {}); // while the API still knows who we are
    try {
      await api('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // Signing out always works on this device, even offline
    }
    logout();
  }, [logout]);

  // After My profile is saved: show the new name everywhere straight away
  const updateUser = useCallback((changes) => {
    setUser((current) => {
      const next = { ...current, ...changes };
      localStorage.setItem(USER_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ user, login, clientLogin, adminLogin, changePassword, switchWorkspace, signOut, updateUser }),
    [user, login, clientLogin, adminLogin, changePassword, switchWorkspace, signOut, updateUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
