insert into public.kiosks (code, location, label, router_identifier, config)
values
    ('caracas-01', 'caracas', 'Totem Caracas Central', 'router-caracas-01', '{"ads_enabled": true, "vision_enabled": true, "voice_enabled": true}'::jsonb),
    ('chacao-01', 'chacao', 'Totem Chacao', 'router-chacao-01', '{"ads_enabled": true, "vision_enabled": true, "voice_enabled": true}'::jsonb)
on conflict (code) do nothing;

insert into public.fare_profiles (code, label)
values
    ('general', 'General'),
    ('estudiante', 'Estudiante'),
    ('adulto_mayor', 'Adulto mayor')
on conflict (code) do nothing;

insert into public.fare_rules (profile_code, zone_origin, zone_destination, formula_key, params, version, active)
values
    ('general', 'caracas', 'chacao', 'lineal', '{"base_amount": 1.00, "per_km_amount": 0.25, "currency": "USD", "minimum_amount": 1.00, "discount_percent": 0, "round_to": 0.05}'::jsonb, 1, true),
    ('estudiante', 'caracas', 'chacao', 'lineal', '{"base_amount": 1.00, "per_km_amount": 0.25, "currency": "USD", "minimum_amount": 0.50, "discount_percent": 50, "round_to": 0.05}'::jsonb, 1, true),
    ('adulto_mayor', 'caracas', 'chacao', 'lineal', '{"base_amount": 1.00, "per_km_amount": 0.25, "currency": "USD", "minimum_amount": 0.60, "discount_percent": 40, "round_to": 0.05}'::jsonb, 1, true)
on conflict (profile_code, zone_origin, zone_destination, version) do nothing;

insert into public.ad_catalog (kiosk_location, category, title, body, vertical, weight)
values
    (null, 'comida', 'Cocina criolla local', 'Sabores tradicionales de la zona', true, 5),
    (null, 'bares', 'Cafe de barrio', 'Punto de encuentro del vecindario', true, 3),
    ('caracas', 'comercios', 'Taller de bicicletas', 'Servicio y reparacion a mano', true, 4),
    ('chacao', 'comercios', 'Libreria comunitaria', 'Lectura y cultura cerca de ti', true, 4);
