-- ============================================================================
-- RoutApp — Seed Unificado (Kioskos, Tarifas, Anuncios y Perfiles)
-- ============================================================================

INSERT INTO public.kiosks (code, location, label, router_identifier, config)
VALUES
  ('CCS-CHACAO-01', 'chacao', 'Parada Inteligente Chacao 01', 'router-chacao-01', '{"ads_enabled": true, "vision_enabled": true, "voice_enabled": true}'::jsonb),
  ('caracas-01', 'caracas', 'Totem Caracas Central', 'router-caracas-01', '{"ads_enabled": true, "vision_enabled": true, "voice_enabled": true}'::jsonb),
  ('chacao-01', 'chacao', 'Totem Chacao', 'router-chacao-01', '{"ads_enabled": true, "vision_enabled": true, "voice_enabled": true}'::jsonb)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.fare_profiles (code, label)
VALUES
  ('general', 'General'),
  ('estudiante', 'Estudiante'),
  ('adulto_mayor', 'Adulto mayor')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.fare_rules (profile_code, zone_origin, zone_destination, formula_key, params, version, active)
VALUES
  ('general', 'caracas', 'chacao', 'lineal', '{"base_amount": 1.00, "per_km_amount": 0.25, "currency": "USD", "minimum_amount": 1.00, "discount_percent": 0, "round_to": 0.05}'::jsonb, 1, true),
  ('estudiante', 'caracas', 'chacao', 'lineal', '{"base_amount": 1.00, "per_km_amount": 0.25, "currency": "USD", "minimum_amount": 0.50, "discount_percent": 50, "round_to": 0.05}'::jsonb, 1, true),
  ('adulto_mayor', 'caracas', 'chacao', 'lineal', '{"base_amount": 1.00, "per_km_amount": 0.25, "currency": "USD", "minimum_amount": 0.60, "discount_percent": 40, "round_to": 0.05}'::jsonb, 1, true)
ON CONFLICT (profile_code, zone_origin, zone_destination, version) DO NOTHING;

INSERT INTO public.ad_catalog (kiosk_location, category, title, body, vertical, weight)
VALUES
  (NULL, 'comida', 'Cocina criolla local', 'Sabores tradicionales de la zona', true, 5),
  (NULL, 'bares', 'Cafe de barrio', 'Punto de encuentro del vecindario', true, 3),
  ('caracas', 'comercios', 'Taller de bicicletas', 'Servicio y reparacion a mano', true, 4),
  ('chacao', 'comercios', 'Libreria comunitaria', 'Lectura y cultura cerca de ti', true, 4);

-- Nota: las cuentas de usuario demo con password_hash PBKDF2/scrypt se crean
-- vía POST /api/auth/register o se habilitan automáticamente en memoria cuando
-- ROUTAPP_DEMO_AUTH=true en services/gateway/.env (ver docs/integracion/01_CONTRATO_CONGELADO.md).
