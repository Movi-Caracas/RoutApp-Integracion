# Prompts de Lanzamiento Rápido (Copy-Paste)

Usa el **Prompt Maestro** si lanzas desde un orquestador (Antigravity / `/teamwork` / OpenCode), o pega los **4 prompts individuales** directamente en instancias separadas en paralelo.

---

## Opción A — Prompt Maestro (1 solo disparo para orquestador)

> **Modelo recomendado para este chat orquestador:** **Claude Sonnet (Medium/High)** para mejor equilibrio velocidad/cuota, o **Claude Opus** si prefieres rigor máximo.

```text
Lee `docs/parada-qa/README.md` y `docs/parada-qa/00_PLAN_MAESTRO_PARADA_QA.md`.
Antes de delegar, verifica `http://localhost:4000/health/liveliness` según `.agents/rules/opencode-startup.md`.

Configuración óptima de modelos al invocar subagentes:
- Subagente 1 (Backend Admin + Supabase): modelo fuerte (`inherit` o `pro`, por manejo de contratos y `supabase_mcp`).
- Subagentes 2 y 3 (Laura + UI/CSS/A11y): `inherit`.
- Subagente `browser` dentro de la Fase 2 (QA visual): `flash`.

Ejecuta en PARALELO la Fase 1 respetando estrictamente la propiedad exclusiva de archivos (si usas `promptfoo`, aísla tus temporales por agente con `--var brief=... --var codigo=file://target_code_a<N>.txt -o .sambanova-eval/results_a<N>.json`):
- Subagente 1: sigue `docs/parada-qa/AGENTE_1_ADMIN_BACKEND_Y_SUPABASE.md` (usa `supabase_mcp` + pipeline `.agents/rules/sambanova-pipeline.md`).
- Subagente 2: sigue `docs/parada-qa/AGENTE_2_LAURA_CHAT_Y_AUTH.md` (usa pipeline `.agents/rules/sambanova-pipeline.md`).
- Subagente 3: sigue `docs/parada-qa/AGENTE_3_UI_LOGOS_CONTRASTE_Y_A11Y.md` (usa `context7` si necesitas docs de CSS/Tailwind/React + pipeline SambaNova).

Cada subagente debe actualizar su fila en `docs/parada-qa/STATUS.md` al terminar.
Cuando los 3 terminen, lanza la Fase 2:
- Subagente 4: sigue `docs/parada-qa/AGENTE_4_QA_BROWSER_Y_DEPLOY.md` (amplía `scripts/verify_integration.mjs`, corre `npm run build:app` y `npm run verify`, ejecuta QA visual con el subagente `browser` en modelo `flash` o MCP `playwright` en `http://127.0.0.1:5173/parada` y `/parada/admin`, y revisa variables/estado con `railway_mcp` sin desplegar a producción).
```

---

## Opción B — Prompts Individuales (para pegar en 4 instancias separadas)

### Agente 1 — Backend Admin & Supabase (`supabase_mcp`)
```text
Actúa como Agente 1 según `docs/parada-qa/AGENTE_1_ADMIN_BACKEND_Y_SUPABASE.md` y `docs/parada-qa/00_PLAN_MAESTRO_PARADA_QA.md`.
Contexto clave: `/parada/admin` falla porque `POST /api/admin/login`, `GET /api/admin/analitica` y `GET /api/admin/users` devuelven 404 en `services/gateway`.
1. Consulta el esquema actual en Supabase con `supabase_mcp` (aplicando `supabase-postgres-best-practices`).
2. Lee (solo lectura) `apps/routapp/src/modules/parada/admin/Admin.tsx` para respetar el contrato JSON exacto.
3. Implementa `services/gateway/src/parada/admin.js`, móntalo en `services/gateway/src/parada/index.js`, conecta `analytics.js` y documenta `TOTEM_ADMIN_USER`, `TOTEM_ADMIN_PASSWORD`, `TOTEM_ADMIN_TOTP_SECRET` en `services/gateway/.env.example`. Haz TOTP opcional si no hay secreto configurado.
4. Aplica las 5 métricas de `.agents/rules/sambanova-pipeline.md` (comprobando `http://localhost:4000/health/liveliness` si usas promptfoo).
5. Edita SOLO tus archivos propios, valida con `node --check` y actualiza tu fila en `docs/parada-qa/STATUS.md`.
```

### Agente 2 — Asistente Laura & Auth UX
```text
Actúa como Agente 2 según `docs/parada-qa/AGENTE_2_LAURA_CHAT_Y_AUTH.md` y `docs/parada-qa/00_PLAN_MAESTRO_PARADA_QA.md`.
Edita ÚNICAMENTE `apps/routapp/src/modules/parada/components/LauraChat.tsx` y `apps/routapp/src/modules/parada/App.tsx`.
1. Añade un input de texto + botón enviar dentro del overlay de Laura conectado a `POST /api/chat` (`{ surface: 'parada', mensajes: [...] }`), conservando el modo voz intacto.
2. Corrige el saludo proactivo para que, cuando `unifiedUser` ya esté autenticado, NO pida iniciar sesión, registrarse ni entrar como invitado.
3. Corrige el solapamiento del botón minimizar (`–`) con el botón `Día`/`Noche` y de la tarjeta flotante con el carrusel de eventos.
4. Aplica las 5 métricas de `.agents/rules/sambanova-pipeline.md`, valida `npm run build:app` y actualiza tu fila en `docs/parada-qa/STATUS.md`.
```

### Agente 3 — UI, Logos, Contraste & Accesibilidad
```text
Actúa como Agente 3 según `docs/parada-qa/AGENTE_3_UI_LOGOS_CONTRASTE_Y_A11Y.md` y `docs/parada-qa/00_PLAN_MAESTRO_PARADA_QA.md`.
Edita ÚNICAMENTE los archivos listados en tu brief (CSS de parada/admin, `admin/components/Login.tsx`, `Header.tsx`, `DestinationView.tsx`, `EventsCarousel.tsx`, `InfoModal.tsx`, `AccessibilityPanel.tsx`).
1. Arregla los logos en blanco (cajas/píldoras vacías) en `/parada` y `/parada/admin` y revisa el texto `RUTAPP PARADA`.
2. Corrige contraste AA en header (clima y reloj) y botón activo `Caminando` en `DestinationView`.
3. Evita el solapamiento del badge `CHACAO` con `"TÚ ESTÁS AQUÍ"` en el mapa y el truncamiento de `PLAZA VENEZUELA`.
4. Pausa `EventsCarousel` en hover/focus, añade `role="dialog"` + `aria-label` al cierre de `InfoModal` y fija el footer (`Restablecer`/`Listo`) en `AccessibilityPanel` para `1280x800`.
5. Valida `npm run build:app` y actualiza tu fila en `docs/parada-qa/STATUS.md`.
```

### Agente 4 — QA Browser/Playwright, Verify & Railway (`railway_mcp`)
```text
Actúa como Agente 4 según `docs/parada-qa/AGENTE_4_QA_BROWSER_Y_DEPLOY.md` (ejecutar cuando Agentes 1, 2 y 3 marquen LISTO en `docs/parada-qa/STATUS.md`).
1. Amplía `scripts/verify_integration.mjs` con prueba 7 para `/api/admin/login`, `/api/admin/analitica`, `/api/admin/users` y `401` sin token.
2. Ejecuta `npm run build:app` y `npm run verify` (7/7 PASS).
3. Ejecuta QA visual/funcional en navegador (`browser` o MCP `playwright`) sobre `http://127.0.0.1:5173/parada` y `/parada/admin`: verifica logos, contraste, chat de texto de Laura (`/api/chat`), mapa, panel de accesibilidad en `1280x800` y login en `/parada/admin`.
4. Usa `railway_mcp` para revisar estado y variables de entorno necesarias (`TOTEM_ADMIN_USER`, `TOTEM_ADMIN_PASSWORD`) sin desplegar a producción.
5. Actualiza `docs/parada-qa/STATUS.md` con el resultado final.
```
