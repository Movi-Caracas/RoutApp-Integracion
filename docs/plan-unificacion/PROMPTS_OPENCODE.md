# Prompts Listos para Nuevo Chat y OpenCode (100% APIs Externas)

## 1. Prompt para abrir el Nuevo Chat Orquestador (Copiar y Pegar)

```text
Lee `docs/plan-unificacion/00_PLAN_MAESTRO_UNIFICACION.md` y `docs/plan-unificacion/STATUS.md`.

REGLA ABSOLUTA:
- PROHIBIDO usar subagentes internos de Antigravity (`invoke_subagent`). Todo el trabajo pesado de código debe ejecutarse mediante OpenCode (`.\start-opencode.ps1`) conectado a LiteLLM en `http://localhost:4000` (Google AI Studio `gemini-flash`/`gemini-pro`, OpenRouter `:free` `openrouter-nemotron-550b`, Cerebras `cerebras-llama-70b`).
- Usa el MCP `context7` siempre que se requiera documentación actualizada de React, Vite, Tailwind, Leaflet, Express o Web Speech API.
- Verifica con `sonar` CLI antes de cada push para que SonarCloud (`Movi-Caracas_RoutApp-Integracion`) pase Quality Gate A.

Empecemos por la Fase 0 (`docs/plan-unificacion/FASE_0_BACKEND_UNIFICADO.md`): verifica primero que `http://localhost:4000/health/liveliness` responda y guíame/ejecuta el flujo con OpenCode respetando el orden estricto de las 5 fases.
```

---

## 2. Prompts Individuales para Pegar Directamente en OpenCode (`.\start-opencode.ps1`)

### Fase 0 — Backend Unificado (usar `gemini-pro` o `openrouter-nemotron-550b`)
```text
Sigue estrictamente `docs/plan-unificacion/FASE_0_BACKEND_UNIFICADO.md` y `docs/plan-unificacion/00_PLAN_MAESTRO_UNIFICACION.md`.
Audita `services/gateway/src/`, unifica la fuente de rutas GeoJSON (`routes/consolidated.js` + `parada/routing.js`), asegura acceso a `/api/gps/*` y `/api/occupancy/*` para ambas superficies (`parada` y `sistema`), unifica `/api/chat` y `/api/ai/assist` con `surface`, amplía `scripts/verify_integration.mjs`, valida con `node --check` y `npm run verify`, y actualiza `docs/plan-unificacion/STATUS.md`.
```

### Fase 1 — GeoJSON & GPS en Paradas (usar `gemini-flash`)
```text
Sigue estrictamente `docs/plan-unificacion/FASE_1_GEOJSON_Y_GPS_PARADAS.md`.
Extrae a `apps/routapp/src/shared/geo/` la carga GeoJSON y el rastreo GPS (`useLiveGps.js`, corrigiendo también el regex S8786 de SonarQube), migra todas las rutas GeoJSON de Movi-Caracas al buscador y `MapCaracas.tsx` de `/parada` usando el mismo motor de rastreo de unidades y trazado de mapa, corrige el badge CHACAO y contraste de botones en `MapCaracas.tsx`, valida `npm run build:app` y actualiza `docs/plan-unificacion/STATUS.md`.
```

### Fase 2 — Laura (`PI-INNOVA-Copia`) & Migración a Móvil (usar `openrouter-nemotron-550b` o `gemini-pro`)
```text
Sigue estrictamente `docs/plan-unificacion/FASE_2_LAURA_PI_INNOVA_Y_MIGRACION.md`.
1. Clona temporalmente `https://github.com/PIINNOVA/RutApp.git` en `.tmp-pi-innova` (fuera de git) e inspecciona exhaustivamente `copias/PI-INNOVA-Copia` comparándolo con `LauraChat.tsx`, `tts.ts`, `ollama.ts`, `uiVoiceCatalog.ts` y `services/gateway/src/parada/chat.js`.
2. Restaura al 100% todas las funcionalidades originales de Laura en `/parada` (manteniendo fallback de texto y auth unificada), valida `npm run build:app` y DETENTE en el checkpoint (`ESPERANDO_PRUEBA_USUARIO`) para que yo la pruebe en mi celular/navegador.
3. Cuando te dé el visto bueno, extrae el núcleo a `apps/routapp/src/shared/laura/` y mígrala a Movi-Caracas (`/sistema`) con UI mobile-first.
```

### Fase 3 — Auditoría Frontend & Normalización UI (usar `gemini-flash` + MCP `context7`)
```text
Sigue estrictamente `docs/plan-unificacion/FASE_3_NORMALIZACION_UI_TV_MOVIL.md`.
Usa `context7` si necesitas docs de Tailwind/React. Crea `apps/routapp/src/shared/styles/design-tokens.css` basado en el diseño limpio y profesional de `/parada`, normaliza las vistas de Movi-Caracas (`/sistema`) manteniendo ergonomía 100% mobile-first (`375px-430px`), pule `/parada` para TV vertical (`9:16`) y `1280x800`, valida `npm run build:app` y actualiza `docs/plan-unificacion/STATUS.md`.
```

### Fase 4 — QA Integral, SonarQube & Release (usar `gemini-flash` + `sonar` CLI)
```text
Sigue estrictamente `docs/plan-unificacion/FASE_4_QA_SONARQUBE_Y_RELEASE.md`.
Ejecuta `npm run build:app`, `npm run verify`, revisa `sonar list issues -p Movi-Caracas_RoutApp-Integracion` y corrige cualquier issue de confiabilidad/seguridad en código nuevo para asegurar Quality Gate A, verifica `git status --short` sin secretos y actualiza `docs/plan-unificacion/STATUS.md`.
```
