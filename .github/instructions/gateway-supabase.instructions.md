---
applyTo: "services/gateway/**"
description: "Reglas de seguridad Express, rutas protegidas, TTS y buenas prácticas Supabase/Postgres para services/gateway."
---

# Reglas para `services/gateway` (Express + Supabase/Postgres)

## 1. Endurecimiento y Funcionalidad Protegida
- **No romper ni relajar:**
  - `requireAdminSession` y verificación de sesiones/tokens en `src/routes/auth.js`, `src/lib/auth.js` y `src/parada/kioskAuth.js`.
  - Rate limiting configurado en el gateway.
  - Endpoint `/api/tts` usando `ASSEMBLYAI_API_KEY` y `TOTEM_ASSEMBLYAI_VOICE=aai-dalia`.
- Nunca devuelvas `err.stack` ni detalles internos de base de datos en respuestas HTTP hacia el cliente.
- Verifica siempre archivos modificados con `node --check`.

## 2. Buenas Prácticas Supabase y Postgres
- **Consultas parametrizadas:** nunca interpolar entradas de usuario en SQL dinámico.
- **RLS (Row Level Security):** toda tabla expuesta debe mantener RLS habilitado y políticas explícitas por rol/tenant.
- **Migraciones seguras:** escribe migraciones idempotentes/reversibles y evita bloqueos prolongados en tablas grandes.
- **Rendimiento:** añade índices en columnas usadas en `WHERE`, `JOIN` y claves foráneas; evita patrones N+1.
- Cuando modifiques esquema, políticas o consultas críticas, audita el proyecto con el servidor MCP `supabase` (`get_advisors`, `list_tables`, `list_migrations`).
