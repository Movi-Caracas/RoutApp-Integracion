# RoutApp — Plan Maestro de Integración (2 PCs / 6 Agentes)

## 1. Objetivo
Unir **PI-INNOVA (Parada Inteligente)** y **MoviCaracas (Sistema)** en una sola plataforma bajo la marca **RoutApp**:
- **Un único Login / Menú Principal** pulcro y moderno (`/login`).
- **Redirección automática por perfil (`es_parada: boolean`)**:
  - `es_parada === true` → perfil **Parada Inteligente** (`/parada`, basado en `fuentes/pi-innova`).
  - `es_parada === false` → perfil **Sistema RoutApp / MoviCaracas** (`/sistema`, basado en `fuentes/movicaracas`).
- **Un único Backend Gateway (Node.js)** en `services/gateway` + modo demo local sin bloqueos.
- **Cero secretos en frontend** (Ollama y Supabase solo desde backend).

---

## 2. Matriz de Propiedad Exclusiva (Cero Conflictos de Merge)

> **Regla de oro:** Ningún agente edita archivos fuera de su columna *Archivos propios*.

| PC | Agente | Rama Git | Archivos Propios (EXCLUSIVOS) | Fuente (SOLO LECTURA) |
|---|---|---|---|---|
| **PC 1** | **A1 — DB & Shared** | `feat/pc1-db-shared` | `supabase/migrations/*`, `supabase/seed.sql`, `packages/shared/*`, `services/gateway/data/*` | `fuentes/pi-innova/{supabase,data}`, `fuentes/movicaracas/supabase` |
| **PC 1** | **A2 — Gateway Core & Auth** | `feat/pc1-gateway-core` | `services/gateway/{package.json,.env.example}`, `services/gateway/src/{server.js,worker.js,lib/*,routes/*,services/*,agents/*}` | `fuentes/movicaracas/{backend,agents}` |
| **PC 1** | **A3 — Gateway Parada** | `feat/pc1-gateway-parada` | `services/gateway/src/parada/*` | `fuentes/pi-innova/backend/*.go` |
| **PC 2** | **B1 — Shell & Login** | `feat/pc2-shell-login` | `apps/routapp/{package.json,vite.config.ts,index.html,tsconfig*.json,tailwind.config.js,postcss.config.js}`, `apps/routapp/src/{main.tsx,App.tsx,auth/*,router/*,pages/LoginPage.tsx,styles/*}`, `apps/routapp/public/brand/*` | `assets/brand/*`, `fuentes/pi-innova/frontend/package.json` |
| **PC 2** | **B2 — Módulo Parada** | `feat/pc2-modulo-parada` | `apps/routapp/src/modules/parada/*`, `apps/routapp/public/parada/*` | `fuentes/pi-innova/frontend/{src,public}` |
| **PC 2** | **B3 — Módulo Sistema & QA** | `feat/pc2-modulo-sistema` | `apps/routapp/src/modules/sistema/*`, `apps/routapp/public/sistema/*`, `scripts/verify_integration.mjs` | `fuentes/movicaracas/frontend/*` |

---

## 3. Protocolo de Ahorro de Tokens (OBLIGATORIO)
1. **Cero exploración ciega:** Cada agente lee **SOLO** `docs/integracion/01_CONTRATO_CONGELADO.md`, su propio `agentes/PC*.md` y las fuentes exactas de su brief.
2. **Copiar por shell, nunca leer archivos masivos:** Prohibido usar `read_file` en `rutapp-data.js` (880 KB), `components.css` (426 KB), `caracas.json`, `public/lugares/*` o `ad-videos/*`.
3. **Contratos congelados:** Ningún agente espera a otro; todos programan contra `01_CONTRATO_CONGELADO.md`.
4. **Reportes de máximo 8 líneas** y actualización de estado en `docs/integracion/STATUS.md` (o al hacer merge).
5. **Verificación local obligatoria** antes de cada commit (`node --check`, `tsc --noEmit`, `npm run build`).
