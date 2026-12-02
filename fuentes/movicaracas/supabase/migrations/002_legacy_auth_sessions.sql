-- ============================================================================
-- Movi-Caracas: Migración 002 - Autenticación Legacy (movi_users y movi_sessions)
-- Origen: movi-unc-piloto/functions/_lib/auth.js
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.movi_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cedula TEXT NOT NULL UNIQUE,
  correo TEXT NOT NULL UNIQUE,
  nombres TEXT NOT NULL,
  apellidos TEXT NOT NULL,
  rol TEXT NOT NULL DEFAULT 'estudiante' CHECK (rol IN ('estudiante', 'docente', 'passenger', 'pasajero', 'conductor', 'driver', 'admin')),
  carrera TEXT NOT NULL DEFAULT '',
  semestre TEXT NOT NULL DEFAULT '',
  telefono TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.movi_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.movi_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_movi_sessions_token_hash ON public.movi_sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_movi_sessions_user_id ON public.movi_sessions (user_id);

ALTER TABLE public.movi_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movi_sessions ENABLE ROW LEVEL SECURITY;

-- Acceso exclusivo vía service_role desde el API Gateway Railway (sin exposición pública directa).
