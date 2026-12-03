# RoutApp Parada Inteligente — Plan Maestro de Correcciones y Orquestación Multi-Agente

> **Propósito:** Documento de contexto completo y guía de orquestación para trabajar las correcciones del módulo **Parada Inteligente** (`/parada` y `/parada/admin`) usando el ecosistema montado de **Subagentes Antigravity + MCP (`supabase_mcp`, `railway_mcp`) + Pipeline SambaNova (LiteLLM + Promptfoo)**.
>
> Diseñado para poder copiarse o referenciarse directamente desde cualquier otra instancia o conversación de Antigravity.

---

## 1. Ecosistema Activo Detectado

| Capa | Componente | Uso en este flujo |
| :--- | :--- | :--- |
| **MCP Servers** | `supabase_mcp` (skills `supabase`, `supabase-postgres-best-practices`) | Inspección de tablas (`kiosks`, `users`, analítica), migraciones, políticas RLS y consultas SQL de verificación. |
| **MCP Servers** | `railway_mcp` (skill `use-railway`) | Variables de entorno (`TOTEM_ADMIN_USER`, `TOTEM_ADMIN_PASSWORD`, `TOTEM_ADMIN_TOTP_SECRET`), despliegue, logs y salud de servicios. |
| **Pipeline Local LLM** | `.agents/rules/sambanova-pipeline.md` + `.sambanova-eval/` (`litellm_config.yaml`, `promptfooconfig.yaml`) | Generación/corrección paralela en 3 instancias SambaNova (`gpt-oss-120b`, `gemma-4-31B-it`, `MiniMax-M3.1-Flash`) vía `localhost:4000` + evaluación con `promptfoo` bajo las 5 métricas estrictas de calidad. |
| **Subagentes Antigravity** | `research`, `browser`, `define_subagent` / `invoke_subagent` (o `run_workflow`) | Exploración read-only, implementación paralela con propiedad exclusiva de archivos, y QA visual/E2E en navegador real. |

---

## 2. Contexto de Pruebas Realizadas (Línea Base)

- **Entorno local:** Frontend Vite en `http://127.0.0.1:5173` (proxy `/api` y `/ad-videos` → `http://127.0.0.1:8000`) y Gateway Express en `http://127.0.0.1:8000`.
- **Gateway (`npm run verify`):** **6/6 pruebas aprobadas** (`/api/health`, `/api/salud`, login `parada@routapp.ve`, login `pasajero@routapp.ve`, `/api/rutas`, `/api/dolar/oficial`, `/api/chat`, `/api/routes`, `/api/ai/assist`, logout).
- **Navegador (`/parada`):** **0 errores de consola** y **0 respuestas HTTP 4xx/5xx** (50 peticiones, todas `200 OK`).

### Credenciales Demo (en `services/gateway/src/lib/auth.js`)
| Correo | Contraseña | `es_parada` | Ruta destino |
| :--- | :--- | :---: | :--- |
| `parada@routapp.ve` | `Parada2026!` | `true` | `/parada` (Tótem Parada Inteligente) |
| `pasajero@routapp.ve` | `RoutApp2026!` | `false` | `/sistema` |
| `conductor@routapp.ve` | `RoutApp2026!` | `false` | `/sistema` |
| `admin@routapp.ve` | `Admin2026!` | `false` | `/sistema` |

### Hallazgo Crítico: `/parada/admin` y Código TOTP
- La vista `/parada/admin` (*Observatorio de Analítica*, `apps/routapp/src/modules/parada/admin/Admin.tsx`) pide `Usuario`, `Clave` y `Código TOTP (si aplica)` y envía `POST /api/admin/login`.
- **Causa raíz del fallo:** `POST /api/admin/login`, `GET /api/admin/analitica` y `GET /api/admin/users` **no existen todavía en `services/gateway`** (`HTTP 404 Cannot POST /api/admin/login`). Solo existían en el backend legado Go (`fuentes/pi-innova/backend/main.go`, donde el usuario temporal era `analista` / `analista1`).

---

## 3. Matriz de Delegación a Subagentes (Propiedad Exclusiva — Cero Conflictos)

> **Regla de oro:** Cada subagente solo edita los archivos listados en su columna **Archivos Propios**. Los Agentes 1, 2 y 3 pueden ejecutarse **en paralelo**; el Agente 4 corre al finalizar los tres primeros.

| Prioridad | Subagente | Brief | Herramientas / MCP / Pipeline | Archivos Propios (EXCLUSIVOS) | Entregable |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **P0** | **Agente 1 — Admin Backend & Supabase** | [`AGENTE_1_ADMIN_BACKEND_Y_SUPABASE.md`](./AGENTE_1_ADMIN_BACKEND_Y_SUPABASE.md) | `supabase_mcp`, skills `supabase` + `supabase-postgres-best-practices`, Pipeline SambaNova | `services/gateway/src/parada/admin.js` (nuevo), `services/gateway/src/parada/index.js`, `services/gateway/src/parada/analytics.js`, `services/gateway/.env.example` | Endpoints `POST /api/admin/login` (TOTP opcional), `GET /api/admin/analitica`, `GET /api/admin/users` + verificación de esquema en Supabase. |
| **P0** | **Agente 2 — Asistente Laura & Auth UX** | [`AGENTE_2_LAURA_CHAT_Y_AUTH.md`](./AGENTE_2_LAURA_CHAT_Y_AUTH.md) | Pipeline SambaNova (`.agents/rules/sambanova-pipeline.md`) | `apps/routapp/src/modules/parada/components/LauraChat.tsx`, `apps/routapp/src/modules/parada/App.tsx` | Fallback de entrada de texto en Laura conectado a `POST /api/chat`, fix del saludo cuando `unifiedUser` está logueado, fix de solapamientos de tarjeta flotante y botón minimizar. |
| **P1** | **Agente 3 — UI, Logos, Contraste & A11y** | [`AGENTE_3_UI_LOGOS_CONTRASTE_Y_A11Y.md`](./AGENTE_3_UI_LOGOS_CONTRASTE_Y_A11Y.md) | Pipeline SambaNova (`.agents/rules/sambanova-pipeline.md`) | `apps/routapp/src/modules/parada/styles/globals.css`, `apps/routapp/src/modules/parada/styles/rework.css`, `apps/routapp/src/modules/parada/admin/admin.css`, `apps/routapp/src/modules/parada/admin/components/Login.tsx`, `apps/routapp/src/modules/parada/components/Header.tsx`, `apps/routapp/src/modules/parada/components/DestinationView.tsx`, `apps/routapp/src/modules/parada/components/EventsCarousel.tsx`, `apps/routapp/src/modules/parada/components/InfoModal.tsx`, `apps/routapp/src/modules/parada/components/AccessibilityPanel.tsx` | Logos visibles en `/parada` y `/parada/admin`, contraste AA en header y botón `Caminando`, fix solapamiento en mapa y truncamiento `PLAZA VENEZUELA`, pausa de carrusel en hover, footer sticky en accesibilidad y `role="dialog"` en modal de eventos. |
| **P0/P2** | **Agente 4 — QA Browser, Verify & Railway** | [`AGENTE_4_QA_BROWSER_Y_DEPLOY.md`](./AGENTE_4_QA_BROWSER_Y_DEPLOY.md) | Subagente `browser`, `railway_mcp` (skill `use-railway`) | `scripts/verify_integration.mjs` | Suite `verify_integration.mjs` ampliada con `/api/admin/*`, `npm run build:app`, QA visual completo en navegador y verificación de variables/deploy en Railway. |

---

## 4. Cómo aplicar el Pipeline SambaNova en los Agentes 1, 2 y 3

Antes de modificar archivos complejos de código, los agentes que usen el pipeline deben seguir `.agents/rules/sambanova-pipeline.md` y `.agents/rules/opencode-startup.md`:
1. Comprobar `http://localhost:4000/health/liveliness` (o levantar `.\start-opencode.ps1` / `litellm --config .sambanova-eval/litellm_config.yaml --port 4000`).
2. Para **evitar colisiones en paralelo**, cada agente usa sus propios archivos temporales (`a1`, `a2`, `a3`):
   - Copiar el archivo objetivo a `.sambanova-eval/target_code_a<N>.txt`.
   - Ejecutar `promptfoo` pasando su brief y salida propios:
     ```powershell
     npx promptfoo@latest eval -c .sambanova-eval/promptfooconfig.yaml --var brief=file://../docs/parada-qa/AGENTE_<N>_....md --var codigo=file://target_code_a<N>.txt -o .sambanova-eval/results_a<N>.json
     ```
3. Seleccionar la propuesta ganadora (`pass: true`, cumpliendo las 5 métricas: formato limpio, integridad, manejo de errores, funciones ≤30 líneas, cero dependencias fantasma) y aplicarla al archivo original.

---

## 5. Prompt Listo para Otra Instancia / Conversación

Copia y pega este prompt en otra instancia de Antigravity para arrancar la orquestación inmediatamente:

```text
Lee `docs/parada-qa/00_PLAN_MAESTRO_PARADA_QA.md` y coordina el flujo multi-agente para resolver los hallazgos de Parada Inteligente.
1. Lanza en paralelo los Agentes 1, 2 y 3 usando sus briefs en `docs/parada-qa/` (respetando la propiedad exclusiva de archivos, los MCPs `supabase_mcp`/`railway_mcp` y el pipeline de `.agents/rules/sambanova-pipeline.md` donde corresponda).
2. Cuando los tres terminen, ejecuta el Agente 4 (`AGENTE_4_QA_BROWSER_Y_DEPLOY.md`) para validar con `npm run build:app`, `npm run verify`, el subagente `browser` y revisar el estado en `railway_mcp`.
```
