# Paquete de Lanzamiento — Parada Inteligente (`docs/parada-qa/`)

Esta carpeta contiene **todo** lo necesario para disparar de golpe los 4 subagentes + MCPs (`supabase`, `railway`, `context7`, `playwright`) + pipeline local (**LiteLLM + OpenCode + SambaNova / promptfoo**).

---

## 1. Pre-vuelo (30 segundos antes de lanzar)

1. **Verificar LiteLLM (`localhost:4000`)**:
   - Comprobar `http://localhost:4000/health/liveliness`.
   - Si no responde:
     - Sesión interactiva con OpenCode + MCPs (`context7`, `supabase`, `playwright`):
       ```powershell
       .\start-opencode.ps1
       ```
     - Solo proxy en segundo plano (para `promptfoo`):
       ```powershell
       litellm --config .sambanova-eval/litellm_config.yaml --port 4000
       ```
       *(En Windows tarda ~30–35 s en quedar listo en el puerto `4000`.)*
2. **Verificar servidores RoutApp locales**:
   - Gateway: `http://127.0.0.1:8000` (`npm run start:gateway`)
   - Frontend: `http://127.0.0.1:5173` (`npm run dev:app`)
   - Login Parada demo: `parada@routapp.ve` / `Parada2026!` → `/parada`

---

## 2. Contenido de esta carpeta

| Archivo | Para qué sirve |
| :--- | :--- |
| [`PROMPTS_LANZAMIENTO.md`](./PROMPTS_LANZAMIENTO.md) | **Empieza aquí.** Prompts listos para copiar y pegar de golpe en el orquestador o en cada subagente/instancia. |
| [`00_PLAN_MAESTRO_PARADA_QA.md`](./00_PLAN_MAESTRO_PARADA_QA.md) | Contexto completo, hallazgos de QA, explicación del TOTP/404 en `/parada/admin` y matriz de propiedad exclusiva de archivos. |
| [`AGENTE_1_ADMIN_BACKEND_Y_SUPABASE.md`](./AGENTE_1_ADMIN_BACKEND_Y_SUPABASE.md) | Brief Agente 1 — Backend `/api/admin/*` + `supabase_mcp` + SambaNova. |
| [`AGENTE_2_LAURA_CHAT_Y_AUTH.md`](./AGENTE_2_LAURA_CHAT_Y_AUTH.md) | Brief Agente 2 — Fallback texto en Laura (`/api/chat`) + saludo autenticado + solapamientos. |
| [`AGENTE_3_UI_LOGOS_CONTRASTE_Y_A11Y.md`](./AGENTE_3_UI_LOGOS_CONTRASTE_Y_A11Y.md) | Brief Agente 3 — Logos en `/parada` y `/parada/admin`, contraste AA, mapa, carrusel y panel accesibilidad. |
| [`AGENTE_4_QA_BROWSER_Y_DEPLOY.md`](./AGENTE_4_QA_BROWSER_Y_DEPLOY.md) | Brief Agente 4 — `verify_integration.mjs` (7/7), `npm run build:app`, QA visual (`browser`/`playwright`) y `railway_mcp`. |
| [`STATUS.md`](./STATUS.md) | Tablero compartido para que cada agente reporte `PENDIENTE` → `EN_CURSO` → `LISTO`. |

---

## 3. Orden de ejecución

```text
FASE 1 (EN PARALELO — Cero conflictos de archivos)
  ├── Agente 1: services/gateway/src/parada/* + supabase_mcp
  ├── Agente 2: LauraChat.tsx + App.tsx
  └── Agente 3: CSS + Header/Destination/Events/InfoModal/Accessibility/Login Admin

FASE 2 (AL TERMINAR FASE 1)
  └── Agente 4: verify_integration.mjs + build + QA navegador + railway_mcp
```
