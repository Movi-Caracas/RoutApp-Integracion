-- ============================================================================
-- Movi-Caracas: Migración 003 - Telemetría GPS en vivo e histórico (BUS_GPS BLE)
-- Origen: movi-unc-piloto/backend/migrations/002_gps_telemetry_supabase.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.gps_live_units (
  unit_id            TEXT PRIMARY KEY,
  lat                DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lon                DOUBLE PRECISION NOT NULL CHECK (lon BETWEEN -180 AND 180),
  speed_ms           DOUBLE PRECISION,
  heading            DOUBLE PRECISION,
  accuracy_m         DOUBLE PRECISION,
  src                TEXT NOT NULL DEFAULT 'gps',
  route_name         TEXT,
  occupancy_aboard   INTEGER,
  occupancy_capacity INTEGER,
  recorded_at        TIMESTAMPTZ NOT NULL,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.gps_telemetry_events (
  id                 BIGSERIAL PRIMARY KEY,
  unit_id            TEXT NOT NULL,
  lat                DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lon                DOUBLE PRECISION NOT NULL CHECK (lon BETWEEN -180 AND 180),
  speed_ms           DOUBLE PRECISION,
  heading            DOUBLE PRECISION,
  accuracy_m         DOUBLE PRECISION,
  src                TEXT NOT NULL DEFAULT 'gps',
  recorded_at        TIMESTAMPTZ NOT NULL,
  received_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gps_telemetry_unit_time
  ON public.gps_telemetry_events (unit_id, recorded_at DESC);

ALTER TABLE public.gps_live_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gps_telemetry_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'gps_live_units' AND policyname = 'gps_live_units_public_read'
  ) THEN
    CREATE POLICY gps_live_units_public_read ON public.gps_live_units
      FOR SELECT USING (true);
  END IF;
END $$;
