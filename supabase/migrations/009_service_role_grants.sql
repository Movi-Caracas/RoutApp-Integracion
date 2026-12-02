-- ============================================================================
-- RoutApp: Migración 009 - Permisos explícitos de Data API para service_role
-- ============================================================================

GRANT USAGE ON SCHEMA public TO service_role;

GRANT ALL PRIVILEGES ON TABLE
  public.profiles,
  public.routes_geojson,
  public.user_telemetry,
  public.route_events,
  public.gps_live_units,
  public.gps_telemetry_events,
  public.unidades,
  public.paradas_ruta,
  public.ocupacion_unidad,
  public.viaje_pasajero_activo,
  public.kiosks,
  public.movi_users,
  public.movi_sessions,
  public.ad_catalog,
  public.sessions,
  public.ad_impressions,
  public.ad_touches,
  public.fare_profiles,
  public.fare_rules,
  public.fx_rates,
  public.accessibility_profiles,
  public.vision_events,
  public.audit_logs,
  public.security_alerts
TO service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON FUNCTION public.get_routes_in_bbox(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION) TO service_role, anon, authenticated;

GRANT SELECT ON TABLE
  public.routes_geojson,
  public.route_events,
  public.gps_live_units,
  public.ocupacion_unidad,
  public.ad_catalog
TO anon, authenticated;
