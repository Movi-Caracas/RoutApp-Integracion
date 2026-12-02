# Agente 2 — Frontend Localizador GPS Bluetooth (`BUS_GPS`) y Mapa en Vivo [PRIORIDAD P0]

> **Rama Git:** `feat/unidad-frontend-gps-ble` (crear desde `main`)
> **Lee SOLO:** `docs/integracion-unidad/01_CONTRATO_HARDWARE_GPS_QR.md`, este archivo y `apps/routapp/public/sistema/js/legacy-modules/telemetry.js`.
> **Regla de tokens:** **PROHIBIDO** leer `SistemaApp.jsx`, `rutapp-data.js`, `components.css` ni `fuentes/`. Programa contra las interfaces congeladas en `01_CONTRATO_HARDWARE_GPS_QR.md`.

---

## Propiedad Exclusiva (SOLO edita o crea estas rutas)
- `apps/routapp/public/sistema/js/legacy-modules/telemetry.js`
- `apps/routapp/src/modules/sistema/components/GpsBlePanel.jsx` *(NUEVO)*
- `apps/routapp/src/modules/sistema/hooks/useLiveGps.js` *(NUEVO)*

## Prohibido tocar
`apps/routapp/src/modules/sistema/SistemaApp.jsx`, `apps/routapp/src/modules/sistema/index.tsx`, `qr-validation.js`, `services/*`, `scripts/*`, `fuentes/*`.

---

## Bugs Críticos Confirmados en `telemetry.js` que Debes Corregir

1. **Bug fatal de `baseUrl === ''` (líneas 156-157):**
   - En producción/desarrollo de RoutApp, el frontend usa proxy same-origin (`MoviLegacy.api.configure({ baseUrl: '' })`).
   - Hoy `telemetry.js` tiene:
     ```js
     const base = apiBaseUrl || (global.MoviLegacy && global.MoviLegacy.api && global.MoviLegacy.api.baseUrl) || '';
     if (!base) return { flushed: batch.length, mode: 'local-demo', batch };
     ```
   - **Consecuencia:** `flushBatch()` SIEMPRE entra al `if (!base)`, descarta la cola y **NUNCA envía nada al backend**.
2. **No existe envío inmediato al recibir un fix BLE:** Solo encola en memoria (`queue`) y nadie llama a `startAutoFlush()`, así que la ubicación nunca llega en tiempo real a otros usuarios.
3. **No existe helper para codificar paquetes binarios de 15 bytes (`encodeBusGpsPacket`):** Necesario para el modo **Simulador BLE** que valida exactamente el mismo pipeline binario (`encodeBusGpsPacket → decodeBusGpsPacket → pushLivePosition → POST /api/gps/fix`) antes de conectar el ESP32 físico.

---

## Tareas Exactas

### 1. Actualizar `apps/routapp/public/sistema/js/legacy-modules/telemetry.js`
Mantener 100% de compatibilidad con `window.MoviLegacy.telemetry`, y aplicar estos cambios:

1. **Agregar `encodeBusGpsPacket({ flag = 2, lat, lon, speedKmh = 0, heading = 0, seq = 0 })`:**
   - Construye un `Uint8Array(15)` Little-Endian exacto según `01_CONTRATO_HARDWARE_GPS_QR.md` sección 1.2:
     - `byte 0`: `flag & 0xff`
     - `bytes 1..4`: `Math.round(lat * 1e7)` (`Int32 LE`)
     - `bytes 5..8`: `Math.round(lon * 1e7)` (`Int32 LE`)
     - `bytes 9..10`: `Math.round(Math.max(0, speedKmh) * 10)` (`Uint16 LE`)
     - `bytes 11..12`: `Math.round(((heading % 360) + 360) % 360 * 10)` (`Uint16 LE`)
     - `byte 13`: `seq & 0xff`
     - `byte 14`: `crc8Dallas(bytes.subarray(0, 14))`
   - Exponerlo en `MoviTelemetry.encodeBusGpsPacket` y agregar `injectSimulatedBlePacket(packetBytes, { unitId, routeName })` que pasa el buffer por `decodeBusGpsPacket(packetBytes)` y ejecuta el **mismo flujo** que `characteristicvaluechanged` del ESP32 real.
2. **Corregir `flushBatch(apiBaseUrl)` para soportar same-origin (`''`):**
   - Resolver `const base = typeof apiBaseUrl === 'string' ? apiBaseUrl : (global.MoviLegacy?.api?.baseUrl ?? '');`
   - Construir URL: `const url = base ? `${base.replace(/\/+$/, '')}/api/telemetry/batch` : '/api/telemetry/batch';`
   - Enviar con `credentials: 'include'`.
   - **No incluir `queuedAt`** en el objeto enviado al backend (enviar solo `{ unit_id, event_type, payload, recorded_at }`).
   - Solo devolver `{ mode: 'local-demo' }` si `typeof fetch !== 'function'`.
3. **Envío inmediato en vivo (`sendLiveFix(record)`):**
   - Crear método `async sendLiveFix(record)` que hace `POST /api/gps/fix` (respetando `baseUrl` same-origin y `credentials: 'include'`).
   - Throttle inteligente en `pushLivePosition`: si llegó un fix nuevo y pasaron ≥ `1500 ms` desde el último envío exitoso (o es el primer fix), dispara `sendLiveFix(record)` automáticamente.
   - Si `sendLiveFix` falla (sin señal celular), mantiene el registro en `this.queue` para reintento por `startAutoFlush(10000)` y guarda el estado del último envío (`lastUploadOk`, `lastUploadAt`, `lastUploadError`, `packetsRx`, `packetsUploaded`, `crcErrors`) accesible vía `getBusGpsBleState()`.
   - Emitir evento `movi:gps-upload` en `window` tras cada envío exitoso o fallido.
4. **Robustez BLE en `connectBusGpsBle({ unitId = 'U-01', routeName = 'R1', onFix = null })`:**
   - Iniciar `startAutoFlush(10000)` automáticamente al conectar.
   - Llevar contadores en `_ble`: `packetsRx`, `crcErrors`, `lastFix`, `lastUploadAt`, `lastUploadOk`, `lastUploadError`.
   - Si `decodeBusGpsPacket` devuelve `{ ok: false }`, incrementar `crcErrors` y emitir estado para diagnosticar en campo si el firmware envía un formato distinto.
   - Mantener soporte para `routeName` en `pushLivePosition`.

### 2. Crear `apps/routapp/src/modules/sistema/components/GpsBlePanel.jsx`
Componente React (usando las clases CSS ya existentes en el módulo Sistema: `.card`, `.btn-brand`, `.btn-ghost`, `.chip`, `.soft-ok`, `.soft-warn`, `.soft-bad`, `.lbl`, `.mono`) que cumple la firma congelada:
```jsx
export default function GpsBlePanel({ unitId = 'U-01', routeName = 'R1', onLiveFix })
```
Debe incluir:
1. **Estado del navegador/entorno:**
   - Detectar `Boolean(navigator.bluetooth)` y `window.isSecureContext`.
   - Si falta HTTPS o el navegador es Safari/iOS, mostrar alerta clara indicando: *"Usa Chrome o Edge en Android/PC sobre HTTPS para conectar el localizador Bluetooth BUS_GPS"*.
2. **Control principal BLE (`BUS_GPS`):**
   - Botón **"Conectar Localizador BLE (`BUS_GPS`)"** / **"Desconectar BLE"** conectado a `window.MoviLegacy.telemetry.connectBusGpsBle({ unitId, routeName, onFix })` y `disconnectBusGpsBle()`.
   - Selector visible de `Unidad` (`U-01`, `R1-07`) y `Ruta` (`R1`, `R2`, `R3`, `R4`, `R5`) con `unitId` inicial por prop.
3. **Telemetría en tiempo real (diagnóstico indispensable en campo):**
   - Semáforo de estado BLE: `Desconectado` / `Buscando BUS_GPS...` / `Conectado · esperando fix` / `FIX OK` / `ALTA PRECISIÓN` / `SIN FIX`.
   - Mostrar en vivo: **Latitud / Longitud** (6 decimales), **Velocidad (km/h)**, **Rumbo (°)**, **Precisión (±m)**, **Secuencia (`seq`)**, **Paquetes RX / Errores CRC**, y **Estado de subida al servidor** (`Último envío a Supabase: hace Xs · OK/Error`, + cuántos paquetes hay en cola offline).
   - Botón **"Forzar envío ahora"** (`flushBatch()`).
4. **Modo Simulador BLE (para pruebas previas sin el ESP32 físico):**
   - Botón **"Simular recorrido BLE (15 bytes CRC-8)"** (iniciar / detener).
   - Cuando está activo, cada `2000 ms` genera un paquete binario real de 15 bytes con `encodeBusGpsPacket()` avanzando por una ruta real de Caracas (Plaza Venezuela `10.4965,-66.8835` → Chacaíto `10.4920,-66.8675` → Altamira `10.4975,-66.8485` → Los Dos Caminos `10.4960,-66.8320`) y lo inyecta vía `injectSimulatedBlePacket()`.
   - Etiquetar claramente como `"SIMULACIÓN BLE ACTIVA"` para no confundirlo con el hardware físico en la unidad.

### 3. Crear `apps/routapp/src/modules/sistema/hooks/useLiveGps.js`
Hook React que cumple la firma congelada en `01_CONTRATO_HARDWARE_GPS_QR.md` sección 4.1:
- Hace polling a `GET /api/gps/live` (cada `intervalMs`, default `2500 ms`) cuando `enabled !== false`.
- Si viene `unitId`, filtra `?unit_id=...`.
- También escucha el evento local `window` `'movi:gps-fix'` para reflejar al instante (<100 ms) la posición propia en la pantalla del conductor sin esperar el polling.
- Maneja cancelación limpia (`AbortController` / `alive = false`) y no tumba la UI si hay pérdida temporal de red (`error` descriptivo manteniendo última lista conocida).

---

## Verificación Obligatoria antes de Commit

1. Validar sintaxis de `telemetry.js`:
   ```powershell
   node --check apps/routapp/public/sistema/js/legacy-modules/telemetry.js
   ```
2. Probar en Node el ciclo binario exacto `encodeBusGpsPacket` → `decodeBusGpsPacket` (verificar que `lat`, `lon`, `speedKmh`, `heading`, `seq`, `flag` coinciden y que alterar 1 byte dispara `error: 'crc'`).
3. Verificar que `GpsBlePanel.jsx` y `useLiveGps.js` no tienen errores de sintaxis ni imports rotos (`npx vite build` o chequeo de imports).
4. Hacer commit en `feat/unidad-frontend-gps-ble` y reportar en ≤8 líneas.
