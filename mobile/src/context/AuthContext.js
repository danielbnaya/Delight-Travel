import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { request } from '../services/ApiService';

const AuthContext = createContext(null);
const storageKey = 'delight-travel.session';

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [starting, setStarting] = useState(true);
  const [restoreError, setRestoreError] = useState(null);
  const activeToken = useRef(null);
  const signOut = useRef(null);

  const restore = useCallback(async () => {
    setStarting(true);
    setRestoreError(null);
    try {
      const token = await SecureStore.getItemAsync(storageKey);
      if (token) {
        const { user } = await request('/auth/me', { token });
        activeToken.current = token;
        setSession({ token, user });
      }
    } catch (error) {
      if (error.status === 401) {
        await SecureStore.deleteItemAsync(storageKey).catch(() => {});
        activeToken.current = null;
        setSession(null);
      } else {
        setRestoreError(error.message);
      }
    } finally {
      setStarting(false);
    }
  }, []);

  useEffect(() => { restore(); }, [restore]);

  const authenticate = async (mode, body) => {
    const { token, user } = await request('/auth/' + mode, { method: 'POST', body });
    await SecureStore.setItemAsync(storageKey, token);
    activeToken.current = token;
    setSession({ token, user });
  };

  const logout = useCallback(() => {
    if (!signOut.current) {
      signOut.current = SecureStore.deleteItemAsync(storageKey).then(() => {
        activeToken.current = null;
        setSession(null);
        setRestoreError(null);
      }).finally(() => { signOut.current = null; });
    }
    return signOut.current;
  }, []);

  const useApi = useCallback(async (path, options) => {
    const token = session?.token;
    try {
      return await request(path, { ...options, token });
    } catch (error) {
      if (token && token === activeToken.current && error.status === 401 && error.code === 'invalid_token') {
        await logout().catch(() => {});
      }
      throw error;
    }
  }, [logout, session?.token]);

  const updateUser = useCallback(async () => {
    const { user } = await useApi('/auth/me');
    setSession(previous => previous?.token === session?.token ? { ...previous, user } : previous);
  }, [useApi, session?.token]);

  return (
    <AuthContext.Provider value={{ session, starting, restoreError, restore, authenticate, useApi, updateUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
