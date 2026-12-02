-- ============================================================================
-- Movi-Caracas: Migración 004 - Sistema de Aforo Transaccional Determinístico
-- Origen: movi-unc-piloto/backend/migrations/001_transactional_occupancy.sql
-- Requiere PostgreSQL 15+ y extensión PostGIS
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;

DO $$
BEGIN
  CREATE TYPE public.estado_viaje_enum AS ENUM (
    'ABORDO_SIN_DESTINO',
    'PARADA_SOLICITADA',
    'DESCENSO_CONFIRMADO'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.unidades (
  unidad_id         VARCHAR(32) PRIMARY KEY,
  placa             VARCHAR(20) NOT NULL,
  tipologia         VARCHAR(64) NOT NULL,
  capacidad_total   INTEGER NOT NULL CHECK (capacidad_total BETWEEN 16 AND 120),
  puestos_sentados  INTEGER NOT NULL CHECK (puestos_sentados >= 0),
  cupo_prioritario  INTEGER NOT NULL DEFAULT 4 CHECK (cupo_prioritario >= 0),
  ruta_id           VARCHAR(64),
  en_servicio       BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.paradas_ruta (
  parada_id         VARCHAR(64) PRIMARY KEY,
  ruta_id           VARCHAR(64) NOT NULL,
  orden             INTEGER NOT NULL,
  nombre            VARCHAR(160) NOT NULL,
  es_terminal       BOOLEAN NOT NULL DEFAULT FALSE,
  ubicacion         GEOGRAPHY(POINT, 4326) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_paradas_ubicacion
  ON public.paradas_ruta USING GIST (ubicacion);

CREATE TABLE IF NOT EXISTS public.ocupacion_unidad (
  unidad_id                   VARCHAR(32) PRIMARY KEY REFERENCES public.unidades(unidad_id) ON DELETE CASCADE,
  aforo_actual                INTEGER NOT NULL DEFAULT 0 CHECK (aforo_actual >= 0),
  puestos_disponibles         INTEGER NOT NULL DEFAULT 0 CHECK (puestos_disponibles >= 0),
  cupos_prioritarios_ocupados INTEGER NOT NULL DEFAULT 0 CHECK (cupos_prioritarios_ocupados >= 0),
  estado_publico              VARCHAR(32) NOT NULL DEFAULT 'AFORO_BAJO',
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.viaje_pasajero_activo (
  id                         UUID PRIMARY KEY,
  unidad_id                  VARCHAR(32) NOT NULL REFERENCES public.unidades(unidad_id) ON DELETE CASCADE,
  ruta_id                    VARCHAR(64) NOT NULL,
  pasajero_id                VARCHAR(64) NOT NULL,
  perfil_tarifario           VARCHAR(32) NOT NULL DEFAULT 'GENERAL',
  metodo_validacion          VARCHAR(16) NOT NULL DEFAULT 'QR_DINAMICO',
  parada_abordaje_id         VARCHAR(64),
  parada_destino_id          VARCHAR(64),
  estado_viaje               public.estado_viaje_enum NOT NULL DEFAULT 'ABORDO_SIN_DESTINO',
  timestamp_abordaje         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  timestamp_solicitud_parada TIMESTAMPTZ,
  timestamp_descenso         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_viaje_unidad_estado
  ON public.viaje_pasajero_activo (unidad_id, estado_viaje);

CREATE INDEX IF NOT EXISTS idx_viaje_parada_destino
  ON public.viaje_pasajero_activo (unidad_id, parada_destino_id)
  WHERE estado_viaje = 'PARADA_SOLICITADA';

ALTER TABLE public.unidades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paradas_ruta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ocupacion_unidad ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.viaje_pasajero_activo ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'ocupacion_unidad' AND policyname = 'ocupacion_unidad_public_read'
  ) THEN
    CREATE POLICY ocupacion_unidad_public_read ON public.ocupacion_unidad
      FOR SELECT USING (true);
  END IF;
END $$;
