// Holds the login token for the whole app. Module 1 adds login(), the current
// user and role-based routing on top of this.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { tokenStore } from '../api/tokenStore';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setTokenState] = useState(() => tokenStore.get());
  const [sessionMessage, setSessionMessage] = useState(null);

  const setToken = useCallback((newToken) => {
    tokenStore.set(newToken);
    setTokenState(newToken);
    setSessionMessage(null);
  }, []);

  const logout = useCallback(() => {
    tokenStore.clear();
    setTokenState(null);
  }, []);

  // The API client reports a rejected token; drop it and explain why (SDS 7.5).
  useEffect(
    () =>
      tokenStore.onUnauthorized(() => {
        setTokenState(null);
        setSessionMessage('Your session has expired. Please log in again.');
      }),
    []
  );

  const value = useMemo(
    () => ({ token, isAuthenticated: Boolean(token), setToken, logout, sessionMessage }),
    [token, setToken, logout, sessionMessage]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
