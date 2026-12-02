# RoutApp — Repositorio Limpio de Integración

Repositorio unificado que fusiona **PI-INNOVA (Parada Inteligente)** y **MoviCaracas (Sistema)** bajo una sola marca (**RoutApp**), un **único Login** con redirección automática por perfil (`es_parada: true` → `/parada`, `es_parada: false` → `/sistema`) y un **único Gateway Node.js**.

## Empieza aquí
1. Lee **[INSTRUCCIONES_PC1_Y_PC2.md](./INSTRUCCIONES_PC1_Y_PC2.md)** para poner a trabajar ambas computadoras de inmediato.
2. Consulta **[docs/integracion/01_CONTRATO_CONGELADO.md](./docs/integracion/01_CONTRATO_CONGELADO.md)** (contrato único de API, DB, Auth `es_parada` y rutas).
3. Monitorea el avance en **[docs/integracion/STATUS.md](./docs/integracion/STATUS.md)**.

## Estructura
```text
RoutApp-Integracion/
├── INSTRUCCIONES_PC1_Y_PC2.md   # Guía paso a paso para arrancar PC 1 y PC 2 ya
├── docs/integracion/            # Plan maestro, contrato congelado, STATUS y 6 briefs
├── fuentes/                     # SOLO LECTURA: código fuente limpio de ambas apps
│   ├── pi-innova/               # Parada Inteligente (backend Go, frontend, data, supabase)
│   └── movicaracas/             # Sistema (backend Express, agents, frontend, data, supabase)
├── apps/routapp/                # Frontend unificado (construido por PC 2)
├── services/gateway/            # Backend Gateway unificado (construido por PC 1)
├── packages/shared/             # Tipos, tokens y config compartida (construido por PC 1)
├── supabase/migrations/         # Migraciones SQL unificadas + es_parada (PC 1)
├── assets/brand/                # Logos oficiales
└── scripts/                     # Script E2E verify_integration.mjs (PC 2)
```
