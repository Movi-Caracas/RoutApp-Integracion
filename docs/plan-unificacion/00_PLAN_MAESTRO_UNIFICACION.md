# Plan Maestro de Unificación — RoutApp (Parada Inteligente + Movi-Caracas)

> **Propósito:** Documento maestro autocontenido para iniciar un nuevo chat o ejecutar directamente con **OpenCode** sin perder contexto.

---

## 0. Regla Cero (Obligatoria)

- **PROHIBIDO usar subagentes internos de Antigravity (`invoke_subagent`)** para generación de código, exploración o refactorización.
- **100% Agentes Externos:** Todo el procesamiento de código se delega a **OpenCode** (`.\start-opencode.ps1`) conectado al proxy local **LiteLLM (`http://localhost:4000`)**, usando las APIs gratuitas configuradas en `.sambanova-eval/litellm_config.yaml` y `.env`:
  - **Principal:** `gemini-flash` (`gemini/gemini-2.5-flash` — Google AI Studio)
  - **Arquitectura / Debugging:** `gemini-pro` (`gemini/gemini-2.5-pro`) y `openrouter-nemotron-550b` (`openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`)
  - **Respaldo automático (fallback ante `429`):** `cerebras-llama-70b` (`cerebras/llama-3.3-70b`)
- **MCP `context7`:** Usar `context7` cada vez que se necesite documentación actualizada de **React, Vite, Tailwind CSS, Leaflet, Express, Web Speech API o Supabase** antes de escribir código.
- **MCP `supabase_mcp` / `railway_mcp`:** Usar solo para consultas/verificaciones de esquema o entorno cuando la fase lo requiera (nunca desplegar sin confirmación).
- **SonarQube CLI (`sonar`):** Verificar issues de confiabilidad/seguridad antes de cada commit/push para garantizar **Quality Gate = PASSED (`A`)** en SonarCloud (`Movi-Caracas_RoutApp-Integracion`) y evitar bloqueos de deploy en Railway.

---

## 1. Arquitectura Objetivo: Una Sola App, Dos Superficies

Dejar de operar `/parada` y `/sistema` como dos apps separadas por login; convertirlas en **un único ecosistema**:
- **Login Unificado (`/`):** Autentica contra `services/gateway/src/routes/auth.js` y decide la vista según `es_parada`:
  - `es_parada = true` → **Superficie Tótem (`/parada`)**: Televisor vertical/volteado (`1080×1920` / `9:16` y kiosco `1280×800`), táctil + voz, alto contraste, modo Día/Noche, más observatorio `/parada/admin`.
  - `es_parada = false` → **Superficie Móvil (`/sistema` — Movi-Caracas)**: App celular *mobile-first* (`375px–430px`), navegación de pulgar, pero heredando la **estética limpia y profesional de Parada** (tokens, tipografía, paleta, contraste AA).
- **Motores Compartidos (`apps/routapp/src/shared/` + `services/gateway/src/`):**
  - **Catálogo GeoJSON consolidado:** `280 rutas + 2619 paradas` compartido entre `/parada` y `/sistema`.
  - **Rastreo GPS en vivo:** El buscador y mapa de `/parada` usan el **mismo sistema de rastreo de unidades y trazado de rutas** que Movi-Caracas.
  - **Asistente Laura:** Restaurada al 100% desde `https://github.com/PIINNOVA/RutApp/tree/master/copias/PI-INNOVA-Copia` (y `fuentes/pi-innova/`) en `/parada`, validada en celular por el usuario, y luego migrada como módulo compartido a `/sistema`.

---

## 2. Orden Estricto de Ejecución (5 Fases)

| Orden | Fase | Brief | Modelo Externo Recomendado | Dependencia |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **Fase 0 — Backend Unificado** | [`FASE_0_BACKEND_UNIFICADO.md`](./FASE_0_BACKEND_UNIFICADO.md) | `gemini-pro` / `openrouter-nemotron-550b` | Ninguna |
| **2** | **Fase 1 — GeoJSON & GPS en Paradas** | [`FASE_1_GEOJSON_Y_GPS_PARADAS.md`](./FASE_1_GEOJSON_Y_GPS_PARADAS.md) | `gemini-flash` | Fase 0 `LISTO` |
| **3** | **Fase 2 — Rescate de Laura & Migración a Móvil** | [`FASE_2_LAURA_PI_INNOVA_Y_MIGRACION.md`](./FASE_2_LAURA_PI_INNOVA_Y_MIGRACION.md) | `openrouter-nemotron-550b` / `gemini-pro` | Fase 0 `LISTO` (+ Checkpoint celular antes de migrar a `/sistema`) |
| **4** | **Fase 3 — Auditoría Frontend & Normalización UI** | [`FASE_3_NORMALIZACION_UI_TV_MOVIL.md`](./FASE_3_NORMALIZACION_UI_TV_MOVIL.md) | `gemini-flash` + `context7` | Fases 1 y 2 `LISTO` |
| **5** | **Fase 4 — QA Integral, SonarQube & Release** | [`FASE_4_QA_SONARQUBE_Y_RELEASE.md`](./FASE_4_QA_SONARQUBE_Y_RELEASE.md) | `gemini-flash` + `sonar` CLI | Fase 3 `LISTO` |

---

## 3. Verificación Obligatoria al Cerrar Cada Fase

1. `node --check` en archivos JS modificados de `services/gateway/src/`.
2. `npm run build:app` (`tsc --noEmit && vite build`) con exit code `0`.
3. `npm run verify` pasando al 100%.
4. `sonar list issues -p Movi-Caracas_RoutApp-Integracion` revisando que no haya nuevos `BUG` / `RELIABILITY` ni `SECURITY` críticos.
5. Actualizar fila correspondiente en [`STATUS.md`](./STATUS.md).
