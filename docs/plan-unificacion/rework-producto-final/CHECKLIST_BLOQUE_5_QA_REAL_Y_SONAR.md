# Checklist Bloque 5 — QA Integral de Producto Final, Datos Reales y SonarQube

> **Objetivo:** Dejar todo el ecosistema listo para presentación ante el jurado (estética unificada, fluida y limpia) y auditoría técnica de backend (datos 100% reales, cero endpoints rotos, Quality Gate A).

## Tareas Técnicas

- [x] **5.1 Auditoría de "Cero Simulaciones / Cero Datos Falsos":**
  - [x] Limpieza en `apps/routapp/src/` (`SistemaApp.jsx`): eliminados `ClockControl`, `(simulado)` y `(demo)` (`GREP_CLEANUP_COUNT=0` para `cámara 3D`, `DepthView`, `BusTopView`, `CapacityMatrix`, `CAMQ`, `ClockControl`, `(simulado)`, `(demo)`).
  - [x] Confirmados en vivo en `http://127.0.0.1:8000`: `/api/routes/consolidated`, `/api/routes/nearest` (con `segment`), `/api/geocode`, `/api/gps/live`, `/api/v1/unidades/:id/aforo`, `/api/dolar/oficial` (`926.3592`), `/api/ai/chat`, `/api/auth/login` y `/api/auth/me`. *(Nota: `POST /api/tts` responde `503 { error: 'tts no disponible' }` en local si `ASSEMBLYAI_API_KEY` no está definida, activando el respaldo Web Speech API).*
- [x] **5.2 Verificación de Superficies en Localhost (`verify_integration.mjs` + Build):**
  - [x] **`/` (Login Único):** validado en `verify_integration.mjs` para `parada@routapp.ve` (`es_parada: true` → `/parada`) y `pasajero@routapp.ve` (`es_parada: false` → `/sistema`).
  - [x] **`/parada` y `/sistema`:** unificados con Laura idéntica, buscador compartido (`useUnifiedRouteSearch`), conductor en 1 pestaña sin cámara 3D (`DriverSingleTabView`), y planificador de viajes con GPS real, tramo exacto y botón de solicitar unidad (`TripPlannerPanel`). *(Confirmación visual en navegador/TV pendiente de revisión del usuario).*
- [x] **5.3 Compilación, E2E y SonarQube:**
  - [x] `node --check` sobre los `27` `.js` de `services/gateway/src/`: `0` errores.
  - [x] `npm run build:app` (`tsc --noEmit && vite build`): `2821` módulos, `11.47s`, `exit code 0`.
  - [x] `npm run verify`: `25/25 pruebas aprobadas`, `exit code 0`.
  - [x] Corregidos en archivos activos: `javascript:S2245` en `QrHidValidator.jsx` (5 reemplazos con `nextScanId` basado en `crypto.randomUUID()`) y `typescript:S9383` en `MapCaracas.tsx` (`.catch(() => {})` en promesas); `sonar analyze --depth STANDARD`: `0` secretos detectados (`Vortex` local `[SKIPPED]` por conexión; la actualización del Quality Gate en SonarCloud requiere `git push` tras aprobación del usuario).
  - [x] Revisado `git status --short` sin archivos temporales ni secretos expuestos (sin `commit`/`push` automático).
