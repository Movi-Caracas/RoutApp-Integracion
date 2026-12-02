-- ============================================================================
-- Movi-Caracas: Esquema Inicial Supabase + PostGIS + RLS + Storage
-- Ejecutar en Supabase SQL Editor o mediante Supabase CLI (`supabase db push`)
-- ============================================================================

-- Paso 1: Habilitar extensión geoespacial PostGIS
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Paso 2: Tablas Clave
-- 2.1 Perfiles de usuario vinculados a auth.users
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'passenger' CHECK (role IN ('passenger', 'driver', 'admin')),
  phone TEXT,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.2 Rutas GeoJSON con geometría espacial SRID 4326
CREATE TABLE IF NOT EXISTS public.routes_geojson (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  route_code TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  geom GEOMETRY(Geometry, 4326) NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índice espacial GIST para consultas por Bounding Box en milisegundos
CREATE INDEX IF NOT EXISTS idx_routes_geojson_geom
  ON public.routes_geojson
  USING GIST (geom);

CREATE INDEX IF NOT EXISTS idx_routes_geojson_metadata
  ON public.routes_geojson
  USING GIN (metadata);

-- 2.3 Telemetría de alto volumen (conteo cámaras 3D, validaciones, ubicación)
CREATE TABLE IF NOT EXISTS public.user_telemetry (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  unit_id TEXT,
  route_id UUID REFERENCES public.routes_geojson(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  location GEOMETRY(Point, 4326),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_telemetry_location
  ON public.user_telemetry
  USING GIST (location);

CREATE INDEX IF NOT EXISTS idx_user_telemetry_recorded_at
  ON public.user_telemetry (recorded_at DESC);

-- 2.4 Eventos e incidencias en ruta
CREATE TABLE IF NOT EXISTS public.route_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id UUID REFERENCES public.routes_geojson(id) ON DELETE CASCADE,
  reported_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  description TEXT,
  location GEOMETRY(Point, 4326) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_route_events_location
  ON public.route_events
  USING GIST (location);

-- Función RPC para consultas espaciales dinámicas por Bounding Box (Viewport)
CREATE OR REPLACE FUNCTION public.get_routes_in_bbox(
  min_lon DOUBLE PRECISION,
  min_lat DOUBLE PRECISION,
  max_lon DOUBLE PRECISION,
  max_lat DOUBLE PRECISION
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  route_code TEXT,
  metadata JSONB,
  geojson JSONB,
  created_at TIMESTAMPTZ
)
LANGUAGE SQL
STABLE
AS $$
  SELECT
    r.id,
    r.name,
    r.route_code,
    r.metadata,
    ST_AsGeoJSON(r.geom)::jsonb AS geojson,
    r.created_at
  FROM public.routes_geojson r
  WHERE r.is_public = TRUE
    AND r.geom && ST_MakeEnvelope(min_lon, min_lat, max_lon, max_lat, 4326);
$$;

-- Paso 3: Seguridad Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routes_geojson ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_telemetry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_events ENABLE ROW LEVEL SECURITY;

-- Profiles: cada usuario lee y actualiza solo su perfil
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Routes: lectura pública para todos
CREATE POLICY "routes_public_read"
  ON public.routes_geojson FOR SELECT
  USING (is_public = TRUE OR auth.uid() = created_by);

CREATE POLICY "routes_owner_write"
  ON public.routes_geojson FOR ALL
  USING (auth.uid() = created_by)
  WITH CHECK (auth.uid() = created_by);

-- Telemetry: usuarios autenticados insertan y leen sus propios registros
CREATE POLICY "telemetry_select_own"
  ON public.user_telemetry FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "telemetry_insert_own"
  ON public.user_telemetry FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Route Events: lectura pública de eventos activos; escritura del autor
CREATE POLICY "route_events_public_read"
  ON public.route_events FOR SELECT
  USING (active = TRUE OR auth.uid() = reported_by);

CREATE POLICY "route_events_insert_auth"
  ON public.route_events FOR INSERT
  WITH CHECK (auth.uid() = reported_by);

CREATE POLICY "route_events_update_own"
  ON public.route_events FOR UPDATE
  USING (auth.uid() = reported_by)
  WITH CHECK (auth.uid() = reported_by);

-- Storage: Bucket geojson-uploads
INSERT INTO storage.buckets (id, name, public)
VALUES ('geojson-uploads', 'geojson-uploads', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "geojson_uploads_auth_read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'geojson-uploads' AND auth.role() = 'authenticated');

CREATE POLICY "geojson_uploads_auth_insert"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'geojson-uploads' AND auth.role() = 'authenticated');
