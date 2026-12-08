// Holds the login token, the current user and their role menu for the whole
// app. On start, a saved token is checked with GET /api/users/me; a token the
// server rejects is dropped by the API client (see apiClient.js).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { tokenStore } from '../api/tokenStore';
import { authApi, usersApi } from '../api/usersApi';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setTokenState] = useState(() => tokenStore.get());
  const [user, setUser] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  // "loading" while a saved token is being checked, so guarded pages wait.
  const [status, setStatus] = useState(() => (tokenStore.get() ? 'loading' : 'ready'));
  const [sessionMessage, setSessionMessage] = useState(null);

  const clearSession = useCallback(() => {
    tokenStore.clear();
    setTokenState(null);
    setUser(null);
    setDashboard(null);
    setStatus('ready');
  }, []);

  const setToken = useCallback((newToken) => {
    tokenStore.set(newToken);
    setTokenState(newToken);
    setSessionMessage(null);
  }, []);

  const login = useCallback(
    async (email, password) => {
      const result = await authApi.login(email, password);
      setToken(result.token);
      setUser(result.user);
      setDashboard(result.dashboard);
      setStatus('ready');
      return result.user;
    },
    [setToken]
  );

  const logout = useCallback(() => {
    clearSession();
    setSessionMessage(null);
  }, [clearSession]);

  const refreshUser = useCallback(async () => {
    const result = await usersApi.me();
    setUser(result.user);
    setDashboard(result.dashboard);
    return result.user;
  }, []);

  // Check a token saved by an earlier visit.
  useEffect(() => {
    if (status !== 'loading') return undefined;
    let cancelled = false;
    usersApi
      .me()
      .then((result) => {
        if (cancelled) return;
        setUser(result.user);
        setDashboard(result.dashboard);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) clearSession();
      });
    return () => {
      cancelled = true;
    };
  }, [status, clearSession]);

  // The API client reports a rejected token; drop it and explain why (SDS 7.5).
  useEffect(
    () =>
      tokenStore.onUnauthorized(() => {
        clearSession();
        setSessionMessage('Your session has expired. Please log in again.');
      }),
    [clearSession]
  );

  const value = useMemo(
    () => ({
      token,
      user,
      dashboard,
      status,
      isAuthenticated: Boolean(token && user),
      setToken,
      login,
      logout,
      refreshUser,
      sessionMessage,
    }),
    [token, user, dashboard, status, setToken, login, logout, refreshUser, sessionMessage]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
