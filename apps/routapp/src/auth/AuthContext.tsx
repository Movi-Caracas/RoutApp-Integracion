import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AuthResponse, RedirectTarget, UserPublic, UserRole } from '@routapp/shared/types';

export interface RegisterInput {
  cedula: string;
  nombres: string;
  apellidos: string;
  correo: string;
  password: string;
  rol?: Extract<UserRole, 'pasajero' | 'estudiante' | 'docente'>;
}

export interface AuthActionResult {
  ok: boolean;
  user: UserPublic | null;
  redirect_to: RedirectTarget;
  error?: string;
}

interface AuthContextValue {
  user: UserPublic | null;
  loading: boolean;
  refreshSession: () => Promise<UserPublic | null>;
  login: (correo: string, password: string) => Promise<AuthActionResult>;
  register: (payload: RegisterInput) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeUser(raw: UserPublic | null | undefined): UserPublic | null {
  if (!raw || typeof raw !== 'object') return null;
  const rol = String(raw.rol || 'pasajero').toLowerCase() as UserRole;
  const esParada = typeof raw.es_parada === 'boolean' ? raw.es_parada : rol === 'parada';
  return {
    id: String(raw.id || ''),
    cedula: String(raw.cedula || ''),
    correo: String(raw.correo || ''),
    nombres: String(raw.nombres || ''),
    apellidos: String(raw.apellidos || ''),
    rol,
    es_parada: esParada,
    kiosk_id: raw.kiosk_id ?? null,
    kiosk_code: raw.kiosk_code ?? null,
    activo: raw.activo !== false,
  };
}

export function getRedirectTarget(user: UserPublic | null): RedirectTarget {
  if (!user) return '/login';
  return user.es_parada === true ? '/parada' : '/sistema';
}

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async (): Promise<UserPublic | null> => {
    try {
      const res = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        setUser(null);
        return null;
      }
      const data = await parseJsonSafe<AuthResponse>(res);
      const nextUser = data?.authenticated ? normalizeUser(data.user) : null;
      setUser(nextUser);
      return nextUser;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (correo: string, password: string): Promise<AuthActionResult> => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ correo: correo.trim(), password }),
      });
      const data = await parseJsonSafe<AuthResponse>(res);
      if (!res.ok || !data?.ok || !data.user) {
        return {
          ok: false,
          user: null,
          redirect_to: '/login',
          error: data?.error || (res.status === 503 ? 'Servicio de autenticación no disponible.' : 'Credenciales inválidas.'),
        };
      }
      const nextUser = normalizeUser(data.user);
      setUser(nextUser);
      return {
        ok: true,
        user: nextUser,
        redirect_to: getRedirectTarget(nextUser),
      };
    } catch {
      return {
        ok: false,
        user: null,
        redirect_to: '/login',
        error: 'No se pudo conectar con el Gateway de RoutApp (http://127.0.0.1:8000).',
      };
    }
  }, []);

  const register = useCallback(async (payload: RegisterInput): Promise<AuthActionResult> => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          ...payload,
          correo: payload.correo.trim(),
          rol: payload.rol || 'pasajero',
        }),
      });
      const data = await parseJsonSafe<AuthResponse>(res);
      if (!res.ok || !data?.ok || !data.user) {
        return {
          ok: false,
          user: null,
          redirect_to: '/login',
          error: data?.error || 'No se pudo completar el registro.',
        };
      }
      const nextUser = normalizeUser(data.user);
      setUser(nextUser);
      return {
        ok: true,
        user: nextUser,
        redirect_to: '/sistema',
      };
    } catch {
      return {
        ok: false,
        user: null,
        redirect_to: '/login',
        error: 'No se pudo conectar con el Gateway de RoutApp.',
      };
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
    } catch {
      /* noop */
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, refreshSession, login, register, logout }),
    [user, loading, refreshSession, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider.');
  }
  return ctx;
}
