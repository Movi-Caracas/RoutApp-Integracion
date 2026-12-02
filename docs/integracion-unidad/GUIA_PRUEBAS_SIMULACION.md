# Guía de Pruebas en Simulación (Previas a Subir a la Unidad)

> **Regla de Oro:** No lleves el equipo a la unidad física hasta completar el **100 % de la Fase 1 (GPS BLE simulado)** y **Fase 2 (Lector QR HID simulado)** en escritorio y en dos dispositivos conectados a Railway HTTPS.

---

## Requisitos Previos

1. Los 4 agentes (`Agente 1..4`) mergeados en `main` y desplegados en Railway (`routapp-gateway` y `routapp-web` en estado `SUCCESS`).
2. Semilla ejecutada en Supabase (`unidades`: `U-01` y `R1-07` presentes).
3. **Dos dispositivos o dos ventanas incógnito distintas:**
   - **Dispositivo A (Simula la unidad / Conductor):** Chrome o Edge, sesión `conductor@routapp.ve` / `RoutApp2026!`.
   - **Dispositivo B (Otro usuario / Pasajero):** Chrome, Edge o Safari, sesión `pasajero@routapp.ve` / `RoutApp2026!`.

---

## Fase 1 (P0 — BLOQUEANTE): Simulación Completa del Localizador GPS Bluetooth

> Sin aprobar todos los puntos de esta fase, **NO continuar** a las demás pruebas.

### Prueba 1.1 — Validación automatizada de protocolo binario y visibilidad multiusuario
Ejecuta desde tu PC (contra local o Railway):
```powershell
$env:ROUTAPP_BASE_URL="https://routapp-web-production.up.railway.app"
node scripts/verify_unidad_e2e.mjs
```
**Resultado esperado:**
- `7/7` pruebas en `[PASS]`.
- La prueba 3 envía un paquete de 15 bytes con CRC-8 Dallas válido para `U-01`.
- La prueba 4 confirma que la sesión de **Pasajero B** recibe esas mismas coordenadas en `GET /api/gps/live` con `source: "supabase"` y `stale: false`.

### Prueba 1.2 — Simulador continuo BLE → Verificación visual en dos dispositivos
1. En **Dispositivo A (Conductor)**, abre `https://routapp-web-production.up.railway.app`, inicia sesión como `conductor@routapp.ve`, entra a **Ruta y GPS** y pulsa **"Simular recorrido BLE (15 bytes CRC-8)"** (o alternativamente corre `node scripts/simulate_gps_ble.mjs --count 0 --interval 2000`).
2. Verifica en **Dispositivo A**:
   - Estado muestra `ALTA PRECISIÓN` o `FIX OK`.
   - Cambian Latitud, Longitud, Velocidad (km/h), Rumbo (°) y Secuencia (`seq`) cada 2 s.
   - El indicador de servidor muestra **`Último envío: OK · hace <3 s`** y **`Errores CRC: 0`**.
3. Abre **Dispositivo B (Pasajero)** en otra red/teléfono (o ventana incógnito) como `pasajero@routapp.ve`:
   - Activa el switch **"Solo GPS real"** (si está disponible) o pulsa **"Centrar en unidad en vivo (`U-01`)"**.
   - **Criterio de aprobación:** El marcador **`EN VIVO · U-01`** aparece en el mapa de Caracas y **se desplaza en tiempo real** (actualizando cada 2–3 s) coincidiendo con las coordenadas que envía el Dispositivo A.
4. Verifica en Supabase (`SQL Editor` o MCP):
   ```sql
   SELECT unit_id, lat, lon, speed_ms, src, recorded_at, updated_at
   FROM public.gps_live_units
   WHERE unit_id = 'U-01';

   SELECT count(*) AS total_eventos_hoy
   FROM public.gps_telemetry_events
   WHERE unit_id = 'U-01' AND received_at > NOW() - INTERVAL '1 hour';
   ```
   - `gps_live_units` debe tener 1 fila reciente (`updated_at` de hace pocos segundos).
   - `gps_telemetry_events` debe ir incrementando en cada paquete recibido.

### Prueba 1.3 — Pérdida y recuperación de señal celular (Cola Offline)
1. Con el simulador BLE corriendo en Dispositivo A, activa **Modo Avión** (o `Offline` en DevTools → Network) durante 15 segundos.
2. Verifica que la UI no se bloquea y el contador **"En cola offline"** sube (ej. `5–7` paquetes retenidos).
3. Desactiva Modo Avión y espera ≤12 segundos (o pulsa **"Forzar envío ahora"**).
4. **Criterio de aprobación:** La cola baja a `0`, el estado vuelve a `OK`, y Dispositivo B vuelve a ver `U-01` en la posición más reciente.

---

## Fase 2 (P1): Simulación del Lector QR Físico (HID `MUNC2`)

### Prueba 2.1 — Escaneo simulado vía script
```powershell
$env:ROUTAPP_BASE_URL="https://routapp-web-production.up.railway.app"
node scripts/simulate_qr_hid.mjs
```
**Resultado esperado:**
- Token `MUNC2` generado y validado por HMAC-SHA256.
- Primer abordaje → `201 Created`, `aforo_actual` aumenta `+1`.
- Segundo abordaje inmediato del mismo usuario → `409 Conflict` (`DUPLICATE_BOARDING`).
- Token alterado (firma inválida) → rechazado localmente antes de llamar al servidor.

### Prueba 2.2 — Escaneo simulado desde la interfaz (o con lector USB físico en PC)
1. En **Dispositivo B (Pasajero)**: abre **"Pagar pasaje"** y genera tu QR.
   - Verifica que el identificador mostrado empieza por `UNC-...` y el token copiable empieza por `MUNC2.`.
2. En **Dispositivo A (Conductor)**: ve a **Validador QR / NFC** (`QrHidValidator`).
   - Verifica el indicador **`Lector físico HID: LISTO`**.
   - **Opción sin hardware:** pulsa **"Simular escaneo lector HID"**.
   - **Opción con lector físico USB/BT ya en mesa:** apunta el lector físico al QR de la pantalla del Dispositivo B y dispara el escaneo.
3. **Criterios de aprobación:**
   - Pantalla cambia a verde **`APROBADO`** en <1 segundo con pitido, nombre del pasajero y nuevo aforo (`1 / 32`).
   - Si vuelves a escanear el mismo QR en menos de 60 s, muestra alerta **`PASE YA VALIDADO RECIENTEMENTE`** y **NO** suma otro pasajero.
   - Al pulsar **"Simular firma inválida"**, muestra alerta roja **`FIRMA INVÁLIDA`**.
   - En **Dispositivo B**, el aforo de la unidad `U-01` se refleja actualizado (`occupancy_aboard: 1`).

---

## Criterio de Aprobación de Simulación (Puerta hacia la Unidad)

| Prueba | Estado | Requisito para salir a la unidad |
|---|---|---|
| `verify_unidad_e2e.mjs` (7/7 PASS contra Railway) | `[ ]` | Obligatorio |
| Dispositivo A simula BLE 15B → Dispositivo B ve `U-01` moverse en mapa | `[ ]` | Obligatorio (P0) |
| Cola offline recupera al volver la red | `[ ]` | Obligatorio (P0) |
| QR `MUNC2` leído por simulador HID / lector en mesa + anti-duplicado | `[ ]` | Obligatorio (P1) |
| `gps_live_units` y `ocupacion_unidad` guardando en Supabase | `[ ]` | Obligatorio |
