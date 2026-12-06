import { useCallback, useEffect, useMemo, useState } from 'react';
import { adminLogin } from '../services/adminApi';
import AdminAuthContext from './adminAuthContextValue';

export default function AdminAuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const logout = useCallback(() => setSession(null), []);

  useEffect(() => {
    if (!session?.expiresAt) return undefined;
    const timeout = window.setTimeout(logout, Math.max(0, session.expiresAt - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [session, logout]);

  const login = useCallback(async (email, password) => {
    const result = await adminLogin(email, password);
    setSession({
      token: result.token,
      admin: result.admin,
      expiresAt: Date.now() + result.expiresIn * 1000,
    });
    return result.admin;
  }, []);

  const value = useMemo(() => ({ ...session, login, logout }), [session, login, logout]);
  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}
