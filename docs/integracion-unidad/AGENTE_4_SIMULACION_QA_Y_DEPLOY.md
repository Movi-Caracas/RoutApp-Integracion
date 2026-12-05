# Agente 4 — Simuladores de Hardware, QA Automatizado E2E y Despliegue Railway [PRIORIDAD P0/P2]

> **Rama Git:** `feat/unidad-qa-simulacion` (crear desde `main`)
> **Lee SOLO:** `docs/integracion-unidad/01_CONTRATO_HARDWARE_GPS_QR.md`, este archivo, `scripts/verify_integration.mjs`, `apps/routapp/server.mjs` y `apps/routapp/public/sistema/js/legacy-modules/{telemetry,qr-validation}.js`.
> **Regla de tokens:** No modifiques código de aplicación (`apps/routapp/src/*` ni `services/gateway/src/*`).

---

## Propiedad Exclusiva (SOLO edita o crea estas rutas)
- `scripts/simulate_gps_ble.mjs` *(NUEVO)*
- `scripts/simulate_qr_hid.mjs` *(NUEVO)*
- `scripts/verify_unidad_e2e.mjs` *(NUEVO)*

## Prohibido tocar
`apps/routapp/src/*`, `apps/routapp/public/*`, `services/gateway/src/*`, `supabase/*`, `fuentes/*`.

---

## Contexto Crítico de Despliegue Detectado

1. `rutapp-gateway` está **ONLINE (`SUCCESS`)** en `https://rutapp-gateway-production.up.railway.app`.
2. `rutapp-web` (`https://rutapp-web-production.up.railway.app`) falló en el último deploy (`fc04a044`) por dos motivos:
   - Los últimos commits locales (`.npmrc` raíz + `apps/routapp/server.mjs`) no estaban subidos a `origin/main`.
   - Railpack ejecuta `npm install` automático antes del `buildCommand` y choca en `ERESOLVE` entre `lightswind@3.2.5` y `framer-motion@14.14.0` si no lee `legacy-peer-deps=true`.
   - **Solución operativa a verificar en Railway:** además de tener `.npmrc` en la raíz de `origin/main`, confirmar la variable de entorno `NPM_CONFIG_LEGACY_PEER_DEPS=true` en el servicio `rutapp-web` en Railway.

---

## Tareas Exactas

### 1. Crear `scripts/simulate_gps_ble.mjs` (Simulador de Hardware ESP32 + NEO-M8N)
Script Node ESM (cero dependencias externas, solo Node nativo) que:
- Implementa exactamente `crc8Dallas`, `encodeBusGpsPacket` (15 bytes Little-Endian) y `decodeBusGpsPacket` idénticos al contrato (`01_CONTRATO_HARDWARE_GPS_QR.md` sección 1.2).
- Incluye una ruta realista de prueba en Caracas (10 waypoints entre Plaza Venezuela `10.4965,-66.8835` → Chacaíto → Altamira → Los Dos Caminos `10.4960,-66.8320`).
- Soporta variables de entorno / flags:
  - `RUTAPP_BASE_URL` (o `ROUTAPP_BASE_URL`, default `http://127.0.0.1:8000`, permite apuntar a `https://rutapp-web-production.up.railway.app` o `https://rutapp-gateway-production.up.railway.app`)
  - `--unit U-01` (default `U-01`)
  - `--interval 2000` (ms entre paquetes)
  - `--count 10` (cantidad de paquetes; `0` = bucle continuo para pruebas en vivo con el navegador abierto!)
- Por cada waypoint:
  1. Empaqueta los 15 bytes + CRC-8.
  2. Imprime el paquete en hexadecimal (ej. `02 45 2E 42 06 ...`) para cotejar con los logs del ESP32 real.
  3. Decodifica los 15 bytes (validando CRC-8) y hace `POST ${BASE_URL}/api/gps/fix`.
  4. Imprime lat/lon, km/h, rumbo, `seq`, código HTTP y `source` (`supabase` o `memory-fallback`).
- También ejecuta 2 casos negativos al inicio (flag `--verify-crc`): paquete truncado (14 bytes) y paquete con 1 bit corrupto → ambos deben ser rechazados por el decodificador.

### 2. Crear `scripts/simulate_qr_hid.mjs` (Simulador de Lector Físico QR HID `MUNC2`)
Script Node ESM (cero dependencias externas, usando `node:crypto` para validar compatibilidad exacta con el HMAC-SHA256 de `qr-validation.js`) que:
- Genera tokens `MUNC2` válidos con `MOVI-UNC-PILOTO-DEMO-2026` (o `ROUTAPP_QR_SECRET`) para varios perfiles (`pasajero`, `estudiante`, `adulto_mayor`).
- Verifica la firma HMAC-SHA256 y la estructura de `MUNC2`.
- Simula la ráfaga HID (caracter por caracter con `Enter` al final) y envía el abordaje a `POST ${BASE_URL}/api/v1/viajes/abordar`.
- Prueba:
  1. Abordaje válido → `201` y `aforo_actual` incrementa `+1`.
  2. Re-escaneo inmediato del mismo pasajero (`DUPLICATE_BOARDING`) → `409`.
  3. Token con firma alterada → rechazado antes de llamar al backend.
  4. Consulta `GET ${BASE_URL}/api/v1/unidades/U-01/aforo` confirmando el aforo actualizado.

### 3. Crear `scripts/verify_unidad_e2e.mjs` (Suite E2E Pre-Unidad — Gate Obligatorio)
Script Node ESM ejecutable contra local (`http://127.0.0.1:8000`) o producción (`RUTAPP_BASE_URL=https://rutapp-web-production.up.railway.app`):

Debe correr **7 pruebas secuenciales** y salir con código `0` solo si pasan 7/7:
1. **Salud & Proxy:** `GET /api/health` → `200 ok: true`.
2. **Auth Dual (Conductor + Pasajero en sesiones separadas):**
   - `POST /api/auth/login` como `conductor@rutapp.ve` (`CookieJar` A) → `es_parada: false`.
   - `POST /api/auth/login` como `pasajero@rutapp.ve` (`CookieJar` B) → `es_parada: false`.
3. **P0 — Paquete BLE 15 bytes + CRC-8 → `POST /api/gps/fix` (Sesión Conductor A):**
   - Codifica y decodifica paquete binario `BUS_GPS` válido para `U-01` en Plaza Venezuela (`10.4965, -66.8835`).
   - Envía a `POST /api/gps/fix` → `200`, `ok: true`.
4. **P0 — Visibilidad por Otro Usuario (`GET /api/gps/live` desde Sesión Pasajero B):**
   - Consulta `GET /api/gps/live?unit_id=U-01` con la cookie del **Pasajero B**.
   - Valida que `U-01` aparece con `Math.abs(lat - 10.4965) < 0.0001`, `Math.abs(lon - (-66.8835)) < 0.0001`, `stale === false`.
5. **P0 — Respaldo Cola Offline (`POST /api/telemetry/batch`):**
   - Envía un lote `gps_fix` (incluso incluyendo campos extra como `queuedAt` para verificar sanitización) → `201` o `202` (nunca `400`).
   - Verifica `GET /api/gps/history/U-01` devuelve eventos registrados.
6. **P1 — Flujo QR Físico `MUNC2` + Anti-Duplicado + Aforo visible:**
   - Genera token `MUNC2` real para el pasajero B, verifica firma HMAC-SHA256, ejecuta `POST /api/v1/viajes/abordar` → `201`.
   - Reintenta el mismo `pasajero_id` inmediatamente → `409`.
   - Pasajero B consulta `GET /api/v1/unidades/U-01/aforo` y verifica que `aforo_actual >= 1`.
7. **Limpieza post-prueba:**
   - Ejecuta `POST /api/v1/unidades/U-01/finalizar-ciclo` (deja `aforo_actual: 0`) y `POST /api/auth/logout` en ambas sesiones.

### 4. Checklist de Despliegue Railway (tras mergear Agentes 1, 2, 3 y 4 en `main`)
1. Ejecutar `npm run build:app` en local y confirmar exit code `0`.
2. Asegurar `git push origin main`.
3. Verificar en Railway:
   - `rutapp-gateway`: deploy `SUCCESS` y `GET https://rutapp-gateway-production.up.railway.app/api/gps/live` responde `200`.
   - `rutapp-web`: configurar `NPM_CONFIG_LEGACY_PEER_DEPS=true` si hace falta, deploy `SUCCESS`, `GET https://rutapp-web-production.up.railway.app/healthz` responde `200`.
4. Ejecutar suite E2E contra producción:
   ```powershell
   $env:RUTAPP_BASE_URL="https://rutapp-web-production.up.railway.app"
   node scripts/verify_unidad_e2e.mjs
   ```
   Solo cuando salga **7/7 PASS** (y `source: "supabase"`), dar luz verde para ejecutar [`CHECKLIST_PRUEBA_EN_UNIDAD.md`](./CHECKLIST_PRUEBA_EN_UNIDAD.md).

---

## Verificación Obligatoria antes de Commit
- `node --check scripts/simulate_gps_ble.mjs`
- `node --check scripts/simulate_qr_hid.mjs`
- `node --check scripts/verify_unidad_e2e.mjs`
- Hacer commit en `feat/unidad-qa-simulacion` y reportar en ≤8 líneas.
