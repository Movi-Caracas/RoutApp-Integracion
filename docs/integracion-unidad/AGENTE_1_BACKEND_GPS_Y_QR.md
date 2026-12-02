# Agente 1 — Backend GPS en Vivo, Aforo QR y Persistencia Supabase [PRIORIDAD P0]

> **Rama Git:** `feat/unidad-backend-gps-qr` (crear desde `main`)
> **Lee SOLO:** `docs/integracion-unidad/01_CONTRATO_HARDWARE_GPS_QR.md`, este archivo, `services/gateway/src/server.js`, `services/gateway/src/lib/supabase.js`, `services/gateway/src/routes/occupancy.js`, `services/gateway/src/services/occupancy.js`, `supabase/migrations/001_init_postgis.sql`, `supabase/migrations/003_gps_telemetry.sql`, `supabase/migrations/004_transactional_occupancy.sql`, `supabase/seed.sql`.
> **Regla de tokens:** No escanees `apps/` ni `fuentes/`.

---

## Propiedad Exclusiva (SOLO edita o crea estas rutas)
- `services/gateway/src/routes/gps.js` *(NUEVO)*
- `services/gateway/src/routes/occupancy.js`
- `services/gateway/src/services/occupancy.js`
- `services/gateway/src/server.js`
- `supabase/seed.sql`

## Prohibido tocar
`apps/*`, `scripts/*`, `services/gateway/src/parada/*`, `services/gateway/src/routes/auth.js`, `fuentes/*`.

---

## Problemas Actuales Confirmados que Debes Corregir

1. **No existen endpoints para publicar/leer ubicación GPS real:** `public.gps_live_units` y `public.gps_telemetry_events` ya existen en Supabase (con grants `service_role` de la migración `009`), pero el gateway nunca escribe ni lee en ellas.
2. **Bug en `POST /api/telemetry/batch` (`server.js` líneas 99-118):** Envía `req.body.records` crudo a `/rest/v1/user_telemetry`. Como `telemetry.js` incluye el campo `queuedAt` (que NO existe en `user_telemetry`), PostgREST falla con error `400`.
3. **Aforo solo en RAM (`services/occupancy.js`):** Solo registra `U-01` en memoria sin persistir en `viaje_pasajero_activo` ni `ocupacion_unidad` en Supabase. Si Railway reinicia el contenedor, el aforo vuelve a `0`.
4. **Supabase sin unidades sembradas:** `public.unidades` y `public.ocupacion_unidad` tienen `0` registros hoy.

---

## Tareas Exactas

### 1. Crear `services/gateway/src/routes/gps.js` (P0 — Crítico)
Implementa `createGpsRouter({ occupancyService })` con los endpoints exactos del contrato (`01_CONTRATO_HARDWARE_GPS_QR.md` sección 2):

- **Caché local en memoria (`liveCache = new Map()`, `historyCache = new Map()`)** como respaldo inmediato cuando Supabase esté offline/demo o para lecturas rápidas.
- **`POST /api/gps/fix`**:
  - Valida `unit_id` (string), `lat` finito en `[-90, 90]`, `lon` finito en `[-180, 180]`. Si falla, devuelve `400`.
  - Normaliza `speed_ms`, `speed_kmh`, `heading`, `accuracy_m`, `src` (default `'ble_bus_gps'`), `route_name`, `recorded_at` (ISO válido o `new Date().toISOString()`).
  - Consulta ocupación actual si `occupancyService` conoce `unit_id` (en `try/catch` para no romper si es otra unidad).
  - Actualiza `liveCache` y `historyCache` (máx. 200 eventos por unidad).
  - Si Supabase está configurado (`supabaseRequest`):
    1. **UPSERT** a `/rest/v1/gps_live_units?on_conflict=unit_id` con header `Prefer: resolution=merge-duplicates,return=representation`.
       - Campos exactos de la tabla `gps_live_units`: `unit_id, lat, lon, speed_ms, heading, accuracy_m, src, route_name, occupancy_aboard, occupancy_capacity, recorded_at, updated_at`.
    2. **INSERT** a `/rest/v1/gps_telemetry_events` con header `Prefer: return=minimal`.
       - Campos exactos de `gps_telemetry_events`: `unit_id, lat, lon, speed_ms, heading, accuracy_m, src, recorded_at`.
  - Si `occupancyService` tiene registrada la unidad, dispara `occupancyService.procesarTelemetria(unit_id, { lat, lng: lon, velocidad_kmh: speed_kmh, timestamp: recorded_at }).catch(() => {})`.
  - Responde `200` con `{ ok: true, source: 'supabase' | 'memory-fallback', unit }`.
- **`GET /api/gps/live`**:
  - Soporta `?unit_id=<id>` y `?max_age_sec=<segundos>` (default `300`; si `0`, no filtra antigüedad).
  - Consulta `GET /rest/v1/gps_live_units?select=*&order=updated_at.desc` (y filtro `unit_id=eq...` si viene).
  - Si Supabase no está configurado o falla, responde desde `liveCache`.
  - Enriquece cada fila con `speed_kmh` (`speed_ms * 3.6`), `age_sec` y `stale` (`age_sec > 60`).
  - Responde `200` con `{ ok: true, source, server_time, units }`.
- **`GET /api/gps/history/:unitId`**:
  - Lee `?limit=50` (clamp `1..200`).
  - Consulta `GET /rest/v1/gps_telemetry_events?unit_id=eq.<id>&order=recorded_at.desc&limit=<n>` con fallback a `historyCache`.
  - Responde `200` con `{ ok: true, source, unit_id, events }`.

### 2. Corregir `POST /api/telemetry/batch` y montar `/api/gps` en `services/gateway/src/server.js`
- Crear una sola instancia compartida `const occupancyService = createDefaultOccupancyService({ cachePublisher: cacheSet });` y pasarla tanto a `createOccupancyRouter(occupancyService)` como a `createGpsRouter({ occupancyService })`.
- Montar `app.use('/api/gps', createGpsRouter({ occupancyService }))`.
- En `POST /api/telemetry/batch`:
  - Sanitizar cada registro de `records[]` antes de insertarlo en `public.user_telemetry`:
    ```js
    const cleanRows = records.map((r) => ({
      unit_id: r.unit_id ? String(r.unit_id) : null,
      event_type: String(r.event_type || 'telemetry'),
      payload: r.payload && typeof r.payload === 'object' ? r.payload : {},
      recorded_at: r.recorded_at || new Date().toISOString()
    }));
    ```
    (**Elimina `queuedAt` y cualquier campo desconocido** para evitar errores `400 PGRST204`).
  - Por cada registro donde `event_type === 'gps_fix'` y `payload` traiga `lat`/`lon` válidos, reutilizar la lógica de persistencia en `gps_live_units` y `gps_telemetry_events` (exportar helper `recordGpsFix` desde `routes/gps.js`).

### 3. Persistencia de Aforo QR en Supabase (`services/occupancy.js` y `routes/occupancy.js`)
- En `createDefaultOccupancyService()`, registrar las unidades de prueba del contrato:
  - `U-01` (placa `UNC-101`, `capacidad_total: 32`, `puestos_sentados: 32`, `cupo_prioritario: 6`, `ruta_id: 'R1'`)
  - `R1-07` (placa `CAR-007`, `capacidad_total: 42`, `puestos_sentados: 32`, `cupo_prioritario: 4`, `ruta_id: 'R1'`)
- Agregar soporte opcional `persistToSupabase` (sin romper ejecución en modo offline/demo):
  - Al llamar `abordar()`: insertar en `public.viaje_pasajero_activo` y hacer UPSERT en `public.ocupacion_unidad` + PATCH a `public.gps_live_units` (`occupancy_aboard`, `occupancy_capacity`) si la unidad existe.
  - Al llamar `confirmarDescensoManual()` o `finalizarCiclo()`: actualizar `public.ocupacion_unidad` y cerrar viajes activos en `public.viaje_pasajero_activo`.
  - En `GET /api/v1/unidades/:unidadId/aforo`: si en memoria `aforo_actual === 0`, intentar leer `public.ocupacion_unidad` en Supabase para reflejar estado persistido tras reinicios.
  - Agregar validación anti-duplicado en `abordar()`: si el mismo `pasajero_id` (distinto de `'anon'`) ya abordó la misma `unidad_id` en los últimos `60` segundos, responder `409 Conflict` con `{ error: 'Pasajero ya validado recientemente en esta unidad.', code: 'DUPLICATE_BOARDING', ocupacion: snapshot }`.

### 4. Semilla de Unidades de Prueba (`supabase/seed.sql`)
Añadir al final de `supabase/seed.sql` (idempotente con `ON CONFLICT DO NOTHING`):
- `INSERT INTO public.unidades` para `U-01` (`UNC-101`, `ENCAVA_ENT610`, `32`, `32`, `6`, `'R1'`, `true`) y `R1-07` (`CAR-007`, `ENCAVA_ENT610`, `42`, `32`, `4`, `'R1'`, `true`).
- `INSERT INTO public.ocupacion_unidad` inicial (`aforo_actual: 0`, `puestos_disponibles: 32/42`, `estado_publico: 'AFORO_BAJO'`).
- Al menos 3 paradas de prueba en `public.paradas_ruta` para `R1` (Plaza Venezuela, Chacaíto, Altamira) con `ST_SetSRID(ST_MakePoint(lon, lat), 4326)::geography`.

---

## Verificación Obligatoria antes de Commit

1. Sintaxis:
   ```powershell
   node --check services/gateway/src/server.js
   node --check services/gateway/src/routes/gps.js
   node --check services/gateway/src/routes/occupancy.js
   node --check services/gateway/src/services/occupancy.js
   ```
2. Levantar el gateway local (`cd services/gateway && node src/server.js`) y verificar con `curl` / Node `fetch`:
   - `POST /api/gps/fix` con `{ unit_id: "U-01", lat: 10.4965, lon: -66.8835, speed_kmh: 24.5, heading: 90, src: "ble_bus_gps" }` → `200 ok: true`.
   - `GET /api/gps/live` → incluye `U-01` con `lat: 10.4965, lon: -66.8835, stale: false`.
   - `GET /api/gps/history/U-01` → devuelve al menos 1 evento.
   - `POST /api/telemetry/batch` incluyendo `queuedAt` en los registros → `201`/`202` SIN error `400`.
   - `POST /api/v1/viajes/abordar` con `pasajero_id: "UNC-TEST001"` → `201` (`aforo_actual: 1`), y un segundo POST inmediato con el mismo `pasajero_id` → `409 DUPLICATE_BOARDING`.
3. Hacer commit en `feat/unidad-backend-gps-qr` y reportar en ≤8 líneas.
