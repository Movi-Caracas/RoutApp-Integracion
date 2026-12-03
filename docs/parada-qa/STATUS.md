# STATUS — Correcciones Parada Inteligente (`docs/parada-qa/`)

> Actualiza tu fila al comenzar y al terminar (`PENDIENTE` → `EN_CURSO` → `LISTO` / `BLOQUEADO`).

| Fase | Agente | Brief | MCP / Herramientas | Estado | Verificación | Notas |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| Fase 1 | Agente 1 — Admin Backend & Supabase | [`AGENTE_1_ADMIN_BACKEND_Y_SUPABASE.md`](./AGENTE_1_ADMIN_BACKEND_Y_SUPABASE.md) | `supabase_mcp`, SambaNova/LiteLLM | `LISTO` | `node --check` + `verify_integration.mjs` (6/6) + `/api/admin/*` E2E | `admin.js`, `index.js`, `analytics.js`, `.env.example`; Supabase verificado (`kiosks`, `movi_users`, `ad_catalog`) |
| Fase 1 | Agente 2 — Asistente Laura & Auth | [`AGENTE_2_LAURA_CHAT_Y_AUTH.md`](./AGENTE_2_LAURA_CHAT_Y_AUTH.md) | SambaNova/LiteLLM | `LISTO` | `npm run build:app` OK (tsc + vite) | `LauraChat.tsx` (TextoLaura: input+Enviar -> `/api/chat`, prop `autenticado`, boton minimizar abajo-dcha, dock a 12px) y `App.tsx` (`autenticado={!!unifiedUser}`, sin prompt-login si hay sesion). Sin QA visual en navegador. |
| Fase 1 | Agente 3 — UI, Logos, Contraste & A11y | [`AGENTE_3_UI_LOGOS_CONTRASTE_Y_A11Y.md`](./AGENTE_3_UI_LOGOS_CONTRASTE_Y_A11Y.md) | `context7`, SambaNova/LiteLLM | `LISTO` | `npm run build:app` | Logos (medallón azul), contraste header/modo activo, dest-pill sin truncar, a11y footer sticky, InfoModal dialog; pendiente: solape CHACAO en MapCaracas.tsx (fuera de alcance) |
| Fase 2 | Agente 4 — QA Browser & Railway | [`AGENTE_4_QA_BROWSER_Y_DEPLOY.md`](./AGENTE_4_QA_BROWSER_Y_DEPLOY.md) | `browser`/`playwright`, `railway_mcp` | `PENDIENTE` | — | `build:app`, `verify` (7/7), QA visual, estado Railway |

## Checklist de Cierre
- [ ] `POST /api/admin/login` responde `200 OK` sin exigir TOTP si no hay secreto configurado
- [ ] Laura permite escribir y responde vía `POST /api/chat` + saludo correcto estando logueado
- [ ] Logos visibles y contraste AA en `/parada` y `/parada/admin`
- [ ] `npm run build:app` en verde
- [ ] `npm run verify` 7/7 en verde
- [ ] QA visual sin errores de consola ni `4xx`/`5xx`
- [ ] Estado/variables en Railway revisadas con `railway_mcp`
