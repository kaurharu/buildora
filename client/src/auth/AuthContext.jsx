// Keeps the signed-in user for the whole app. The token lives in localStorage (System Design 6.2).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, onSessionEnded, tokenStore } from '../api/client.js';
import * as copies from '../offline/copies.js';
import { turnOff as stopPush } from '../push/push.js';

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

  const login = useCallback(
    async ({ email, password, category }) => {
      const { token, user: u } = await api('/api/v1/auth/login', {
        method: 'POST', auth: false, body: { email, password, category },
      });
      saveSession(token, u);
      return u;
    },
    [saveSession],
  );

  const adminLogin = useCallback(
    async ({ email, password }) => {
      const { token, user: u } = await api('/api/v1/auth/admin/login', {
        method: 'POST', auth: false, body: { email, password },
      });
      saveSession(token, u);
      return u;
    },
    [saveSession],
  );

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

  // One login, several businesses (A5): a new token for the other one
  const switchWorkspace = useCallback(
    async (tenantId) => {
      const { token, user: u } = await api('/api/v1/auth/switch-workspace', { method: 'POST', body: { tenantId } });
      saveSession(token, u);
    },
    [saveSession],
  );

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
    () => ({ user, login, adminLogin, changePassword, switchWorkspace, signOut, updateUser }),
    [user, login, adminLogin, changePassword, switchWorkspace, signOut, updateUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
