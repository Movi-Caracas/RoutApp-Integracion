-- ============================================================================
-- RoutApp: Migración 008 - Login Unificado con discriminación es_parada
-- Une public.movi_users (Sistema) con public.kiosks (Paradas Inteligentes)
-- ============================================================================

ALTER TABLE public.movi_users
  ADD COLUMN IF NOT EXISTS es_parada BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.movi_users
  ADD COLUMN IF NOT EXISTS kiosk_id UUID NULL REFERENCES public.kiosks(id) ON DELETE SET NULL;

-- Permitir el rol 'parada' además de los roles de sistema existentes
DO $$
DECLARE
  constraint_name TEXT;
BEGIN
  SELECT conname INTO constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.movi_users'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%rol%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.movi_users DROP CONSTRAINT %I', constraint_name);
  END IF;
END $$;

ALTER TABLE public.movi_users
  ADD CONSTRAINT movi_users_rol_check
  CHECK (rol IN ('estudiante', 'docente', 'passenger', 'pasajero', 'conductor', 'driver', 'admin', 'parada'));

CREATE INDEX IF NOT EXISTS idx_movi_users_es_parada ON public.movi_users (es_parada);
CREATE INDEX IF NOT EXISTS idx_movi_users_kiosk_id ON public.movi_users (kiosk_id);

COMMENT ON COLUMN public.movi_users.es_parada IS
  'TRUE si la cuenta corresponde a una parada inteligente (/parada); FALSE para usuarios del sistema RoutApp (/sistema).';
