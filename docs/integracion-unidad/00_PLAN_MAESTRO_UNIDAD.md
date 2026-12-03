# RoutApp — Plan Maestro de Integración y Simulación en Unidad (GPS BLE + Lector QR Físico)

> **Prioridad absoluta (P0):** El **Localizador GPS Bluetooth (`BUS_GPS`, ESP32 + NEO-M8N)** es el componente crítico. Sin la cadena completa `Hardware BLE → Página Conductor → Gateway → Supabase → Mapa de otro usuario`, no se debe pasar a pruebas completas en la unidad.

---

## 1. Objetivo Operativo

Dejar lista, simulada y verificada la integración de hardware real en **RoutApp** (`apps/routapp` + `services/gateway` + Supabase + Railway) para ejecutar pruebas en una unidad de transporte:

1. **Localizador GPS por Bluetooth (P0 — Bloqueante):**
   - El hardware GPS (`BUS_GPS`, ESP32 + NEO-M8N) transmite paquetes binarios de 15 bytes con CRC-8 por BLE hacia el navegador del dispositivo en la unidad (Chrome/Edge en Android o PC, por HTTPS).
   - La página del conductor recibe los paquetes, decodifica coordenadas/velocidad/rumbo, muestra el estado en vivo y los envía al backend (`POST /api/gps/fix` y cola offline `POST /api/telemetry/batch`).
   - El Gateway registra la última ubicación en `public.gps_live_units` y el histórico en `public.gps_telemetry_events` (Supabase).
   - **Otro usuario** (pasajero en otro teléfono, panel web o parada) consulta `GET /api/gps/live` y visualiza la **posición real en vivo** de la unidad en el mapa.
2. **Lector QR Físico HID (P1 — Basado en código legado `qr-validation.js`):**
   - El pasajero genera su pase QR firmado con HMAC-SHA256 formato `MUNC2.<base64url>.<hmac16>` desde `MoviLegacy.qr.makeToken()`.
   - El dispositivo de la unidad escucha el **lector físico QR USB/Bluetooth en modo teclado HID** mediante `MoviLegacy.qr.attachHidScanner()` (`MUNC1.` / `MUNC2.` terminado en `Enter`).
   - Al leer el QR, valida firma criptográfica, bloquea doble escaneo en ventana de enfriamiento, registra el abordaje en `POST /api/v1/viajes/abordar` (persistido en Supabase) y actualiza el aforo visible para otros usuarios.
3. **Simulación Obligatoria antes de salir a la Unidad:**
   - Todo el flujo (paquetes binarios de 15 bytes CRC-8 del BLE GPS + ráfagas HID del lector QR + persistencia en Supabase + visualización multiusuario) se valida primero con simuladores y scripts E2E antes de subir a la unidad.

---

## 2. Arquitectura y Flujo de Datos Real

```text
[Hardware ESP32 + NEO-M8N (BLE: BUS_GPS)]
        │  Web Bluetooth (15 bytes + CRC-8 Dallas)
        ▼
[Navegador Unidad · Conductor (/sistema)]  ◄─── [Lector QR Físico USB/BT HID]
        │  POST /api/gps/fix (inmediato)            │  keydown MUNC2...Enter
        │  POST /api/telemetry/batch (respaldo)     │  POST /api/v1/viajes/abordar
        ▼                                           ▼
[routapp-web (server.mjs proxy HTTPS same-origin)]
        │
        ▼
[routapp-gateway (Node/Express)]
        │
        ├──► Supabase: public.gps_live_units (UPSERT última posición)
        ├──► Supabase: public.gps_telemetry_events (INSERT histórico)
        ├──► Supabase: public.unidades / ocupacion_unidad / viaje_pasajero_activo
        │
        ▼  GET /api/gps/live (polling cada 2–3 s) + GET /api/v1/unidades/:id/aforo
[Otro Usuario · Pasajero / Panel (/sistema)] ──► Mapa Leaflet muestra ubicación y aforo reales
```

---

## 3. Matriz de Delegación a Agentes (Propiedad Exclusiva — Cero Conflictos)

> **Regla de oro:** Ningún agente edita archivos fuera de su columna **Archivos Propios**. Todos programan contra [`01_CONTRATO_HARDWARE_GPS_QR.md`](./01_CONTRATO_HARDWARE_GPS_QR.md).

| Prioridad | Agente | Brief | Rama Git | Archivos Propios (EXCLUSIVOS) | Entregable Principal |
|---|---|---|---|---|---|
| **P0** | **Agente 1 — Backend GPS, Aforo & Supabase** | [`AGENTE_1_BACKEND_GPS_Y_QR.md`](./AGENTE_1_BACKEND_GPS_Y_QR.md) | `feat/unidad-backend-gps-qr` | `services/gateway/src/routes/gps.js` (nuevo), `services/gateway/src/routes/occupancy.js`, `services/gateway/src/services/occupancy.js`, `services/gateway/src/server.js`, `supabase/seed.sql` | Endpoints `/api/gps/fix`, `/api/gps/live`, `/api/gps/history/:unitId`, fix `/api/telemetry/batch`, persistencia Supabase de GPS y aforo, semilla unidad `U-01`. |
| **P0** | **Agente 2 — Frontend Localizador GPS BLE** | [`AGENTE_2_FRONTEND_GPS_BLE.md`](./AGENTE_2_FRONTEND_GPS_BLE.md) | `feat/unidad-frontend-gps-ble` | `apps/routapp/public/sistema/js/legacy-modules/telemetry.js`, `apps/routapp/src/modules/sistema/components/GpsBlePanel.jsx` (nuevo), `apps/routapp/src/modules/sistema/hooks/useLiveGps.js` (nuevo) | Fix bug `baseUrl: ''`, conexión BLE `BUS_GPS`, envío real al Gateway + cola offline, simulador BLE binario de 15 bytes en UI, y hook `useLiveGps` para otros usuarios. |
| **P1** | **Agente 3 — Frontend QR Físico HID + Cableado UI** | [`AGENTE_3_FRONTEND_QR_HID_Y_UI.md`](./AGENTE_3_FRONTEND_QR_HID_Y_UI.md) | `feat/unidad-frontend-qr-ui` | `apps/routapp/public/sistema/js/legacy-modules/qr-validation.js`, `apps/routapp/src/modules/sistema/components/QrHidValidator.jsx` (nuevo), `apps/routapp/src/modules/sistema/SistemaApp.jsx`, `apps/routapp/src/modules/sistema/index.tsx` | QR `MUNC2` en Pasajero, lector físico HID en Conductor (`QrHidValidator`), y montaje de `GpsBlePanel` + marcadores GPS reales (`useLiveGps`) en `MapView` y `BusKit`/`MobileKit`. |
| **P0/P2** | **Agente 4 — Simuladores, QA E2E & Deploy Railway** | [`AGENTE_4_SIMULACION_QA_Y_DEPLOY.md`](./AGENTE_4_SIMULACION_QA_Y_DEPLOY.md) | `feat/unidad-qa-simulacion` | `scripts/simulate_gps_ble.mjs` (nuevo), `scripts/simulate_qr_hid.mjs` (nuevo), `scripts/verify_unidad_e2e.mjs` (nuevo) | Scripts de simulación BLE 15 bytes + QR HID `MUNC2`, suite E2E completa, verificación de build y despliegue limpio de `routapp-web` en Railway. |

---

## 4. Orden de Ejecución y Merge Recomendado

1. **Ola 1 (En paralelo — Foco P0 GPS):**
   - Lanzar **Agente 1** (Backend GPS/QR + Supabase) y **Agente 2** (Frontend BLE `BUS_GPS` + `useLiveGps`) simultáneamente.
   - También puede lanzarse **Agente 4** en paralelo para construir los scripts de simulación contra el contrato congelado.
2. **Ola 2 (Cableado final + QR Físico HID):**
   - Lanzar **Agente 3** (puede iniciar en paralelo contra el contrato congelado de `GpsBlePanel` / `useLiveGps`, y verificar `npm run build:app` tras mergear Agente 2).
3. **Ola 3 (Merge + Simulación + Deploy):**
   - Mergear en `main`: `Agente 1 → Agente 2 → Agente 3 → Agente 4`.
   - Ejecutar `npm run build:app` y `node scripts/verify_unidad_e2e.mjs` siguiendo [`GUIA_PRUEBAS_SIMULACION.md`](./GUIA_PRUEBAS_SIMULACION.md).
   - Subir a `origin/main` y validar `routapp-web` + `routapp-gateway` en verde en Railway.
4. **Ola 4 (Prueba física en la unidad):**
   - Ejecutar [`CHECKLIST_PRUEBA_EN_UNIDAD.md`](./CHECKLIST_PRUEBA_EN_UNIDAD.md) empezando obligatoriamente por el bloque de **Localizador GPS BLE**.

---

## 5. Tablero de Seguimiento (Actualizar al finalizar cada agente)

| Agente | Rama | Estado | Verificación | Notas |
|---|---|---|---|---|
| Agente 1 — Backend GPS & QR | `feat/unidad-backend-gps-qr` | `LISTO` | `/api/gps/{fix,live,history}` + `/api/telemetry/batch` + `/api/v1/viajes/abordar` OK | Integrado directo en workspace |
| Agente 2 — Frontend GPS BLE | `feat/unidad-frontend-gps-ble` | `LISTO` | `encodeBusGpsPacket` 15B+CRC-8 + `sendLiveFix` + `GpsBlePanel` + `useLiveGps` OK | Integrado directo en workspace |
| Agente 3 — Frontend QR HID & UI | `feat/unidad-frontend-qr-ui` | `LISTO` | `npm run build:app` (`tsc --noEmit && vite build`) 0 errores + HID `MUNC2` + mapa en vivo | Integrado directo en workspace |
| Agente 4 — Simulación, QA & Deploy | `feat/unidad-qa-simulacion` | `LISTO` | `verify_unidad_e2e.mjs` 7/7 + `simulate_gps_ble` + `simulate_qr_hid` + `verify_integration` 6/6 | Pendiente confirmación para push/deploy Railway |

---

## 6. Índice de Documentos de esta Carpeta

- [`00_PLAN_MAESTRO_UNIDAD.md`](./00_PLAN_MAESTRO_UNIDAD.md) — Este documento (visión general, matriz y seguimiento).
- [`01_CONTRATO_HARDWARE_GPS_QR.md`](./01_CONTRATO_HARDWARE_GPS_QR.md) — **Contrato congelado** de protocolo BLE, endpoints HTTP, tablas Supabase, formato QR `MUNC2`/HID y props React.
- [`AGENTE_1_BACKEND_GPS_Y_QR.md`](./AGENTE_1_BACKEND_GPS_Y_QR.md) — Instrucciones ejecutables para Agente 1.
- [`AGENTE_2_FRONTEND_GPS_BLE.md`](./AGENTE_2_FRONTEND_GPS_BLE.md) — Instrucciones ejecutables para Agente 2.
- [`AGENTE_3_FRONTEND_QR_HID_Y_UI.md`](./AGENTE_3_FRONTEND_QR_HID_Y_UI.md) — Instrucciones ejecutables para Agente 3.
- [`AGENTE_4_SIMULACION_QA_Y_DEPLOY.md`](./AGENTE_4_SIMULACION_QA_Y_DEPLOY.md) — Instrucciones ejecutables para Agente 4.
- [`GUIA_PRUEBAS_SIMULACION.md`](./GUIA_PRUEBAS_SIMULACION.md) — Guion paso a paso de pruebas en simulación antes de ir a la unidad.
- [`CHECKLIST_PRUEBA_EN_UNIDAD.md`](./CHECKLIST_PRUEBA_EN_UNIDAD.md) — Checklist operativo de campo dentro del autobús (criterio GO / NO-GO).
- [`BRIEF_UBICACION_REAL_Y_MAPA_LIMPIO.md`](./BRIEF_UBICACION_REAL_Y_MAPA_LIMPIO.md) — Brief Fase 2.1 adaptado al ecosistema **SambaNova + LiteLLM + Promptfoo + MCPs (`supabase_mcp`, `railway_mcp`, `chrome_devtools`)** (GPS real del dispositivo, ubicación real del usuario para ruteo y mapa limpio sin saturación).
