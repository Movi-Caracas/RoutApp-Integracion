# Instrucciones Completas de Trabajo — RoutApp-Integracion (Exportación Markdown)

Documento consolidado para importar en **GitHub Copilot (VS Code Agent Mode)** u otra IA de desarrollo. Incluye las instrucciones globales, reglas por dominio, flujo OpenCode + LiteLLM, prompts reutilizables y la configuración MCP sin secretos.

Este archivo es una copia de referencia; los archivos de instrucciones y configuraciones del repositorio son la fuente de verdad. Verifica sus valores actuales antes de ejecutar comandos o copiar esta exportación a otro entorno.

---

## 1. Instrucciones Globales del Repositorio (`.github/copilot-instructions.md`)

### 1.1 Protocolo Obligatorio de Secretos (SonarQube)

Antes de actuar sobre cualquier prompt o cambio:
- Verifica que no contenga API keys, tokens de acceso, contraseñas, claves privadas (SSH/PGP/TLS), connection strings con credenciales ni cookies/bearer tokens.
- Si detectas un posible secreto en un prompt, **detente de inmediato**, informa al usuario que puede estar expuesto en historial/logs y recomienda rotar la credencial en su origen.
- **Nunca subas `.env`, credenciales ni secretos a Git** (`.gitignore` ya excluye `.env`, `.env.local`, `.env.*.local` y `.sambanova-eval/`).
- Antes de hacer `git push`, valida los cambios con:
  ```powershell
  git diff HEAD -- | sonar analyze secrets --stdin
  ```

### 1.2 Arquitectura del Monorepo y Zonas Protegidas

| Ruta | Propósito | Reglas críticas |
| :--- | :--- | :--- |
| `apps/routapp/` | Frontend Vite + React y servidor web | Mantener hardening HTTP/404 y `Permissions-Policy: camera=(self), microphone=(self), geolocation=(self), payment=()` en `apps/routapp/server.mjs`. |
| `apps/routapp/src/modules/parada/` | Módulo Parada / Tótem | Conservar flujo de quiosco y voz Laura. |
| `apps/routapp/src/modules/sistema/SistemaApp.jsx` | UI activa del módulo Sistema (cargada por `index.tsx` junto con `public/sistema/js/*.js`) | **NO** editar `public/sistema/js/app.jsx` asumiendo que es la app activa. Al editar componentes con `useApp()`, desestructurar explícitamente todas las variables usadas (`lang`, `setLang`, etc.). |
| `apps/routapp/src/shared/laura/` | Cliente y UI compartida de Laura (`LauraParadaExperience.tsx`, `useLauraAssistant.ts`, `lauraClient.ts`) | Mantener sincronía de comandos entre Parada y Movilidad (`/sistema`). |
| `apps/routapp/src/pages/LoginPage.tsx`, `AuthContext.tsx` | Autenticación frontend | Mantener sincronía con sesiones del gateway. |
| `services/gateway/` | Gateway Express unificado (`/parada` y `/sistema`) | Preservar `ASSEMBLYAI_API_KEY` + `TOTEM_ASSEMBLYAI_VOICE=aai-dalia` en `/api/tts`, `requireAdminSession` y rate limiting. |
| `services/gateway/src/routes/auth.js`, `lib/auth.js`, `parada/kioskAuth.js` | Autenticación y sesiones en backend | No relajar validación de tokens, cookies ni permisos admin. |
| `packages/shared/` | Contratos y utilidades compartidas | Verificar compatibilidad entre `apps/routapp` y `services/gateway`. |

### 1.3 Reglas de Terminal en Windows PowerShell 5.1

- **Prohibido usar `&&` o `||`** para encadenar comandos. Usa `;` y verifica `$LASTEXITCODE` o `$?`.
- **Prohibido asumir utilidades POSIX** (`head`, `tail`, `grep`, `sed`, `rm -rf`, `cat <<EOF`). Usa cmdlets de PowerShell (`Select-String`, `Get-Content -TotalCount`, `Remove-Item`) o `node -e`.
- Para sondeos HTTP locales usa `curl.exe -s --max-time 3` (evita `Invoke-WebRequest` sin `-UseBasicParsing`).

### 1.4 Flujo de Trabajo Híbrido (Copilot + OpenCode + LiteLLM)

- La IA principal actúa como orquestador: diagnóstico, diseño, uso de servidores MCP (`context7`, `supabase`, `railway`, `sonarqube`, `playwright`, `testsprite`), verificación y despliegues.
- Para **ahorrar tokens/cuota** en ediciones acotadas o repetitivas, delega cambios a **OpenCode** conectado al proxy local **LiteLLM** (`http://127.0.0.1:4000`) usando `/delegar-opencode` o `opencode run --standalone --model ... --auto`.
- Tras **cualquier** edición en JS/JSX/TS/TSX (propia o delegada), verifica que no existan variables indefinidas ni errores de compilación (`node --check`, `npx tsc --noEmit --allowJs --checkJs` cuando aplique, y `npm run build:app`).

### 1.5 Checklist Obligatorio Antes de Cerrar Cambios

1. **Sintaxis JS/MJS:** `node --check <archivo>` en cada `.js`/`.mjs` modificado.
2. **Build frontend:** `npm run build:app`.
3. **Suite de verificación:** `npm run verify`.
   - Si el puerto `8000` está ocupado localmente, ejecuta en puerto aislado:
     ```powershell
     $env:PORT='8099'; $env:ROUTAPP_GATEWAY_URL='http://127.0.0.1:8099'; npm run verify
     ```
4. **Escaneo de secretos:** `git diff HEAD -- | sonar analyze secrets --stdin` (debe reportar 0 hallazgos e incluye cambios preparados y no preparados).
5. **Push a remoto:** solo con autorización explícita; para un pull request, publica la rama de trabajo y no `main`.
6. **SonarCloud Quality Gate (`OK`):** proyecto `Movi-Caracas_RoutApp-Integracion`, rama `main` (vía MCP `sonarqube` o `sonar quality-gate status -p Movi-Caracas_RoutApp-Integracion --branch main --format json`).
7. **Railway (`SUCCESS`):** proyecto `lucid-ambition` (`97e7750c-3aaf-4c72-beba-d14280a31f85`), ambiente `production` (`5e3965ac-6334-40b8-bc7f-3288ce2cc745`), verificar mediante MCP `railway` que ambos servicios queden en `SUCCESS`:
   - `routapp-web` (`cd867a47-28fe-4a73-a19b-0448ad535788`)
   - `routapp-gateway` (`d28cb7b8-8078-4ddd-a226-3be18abdc210`)

### 1.6 Backlog Prioritario Verificado (`docs/AUDITORIA_BUGS_ESTADO_REAL.md`)

Consulta [`docs/AUDITORIA_BUGS_ESTADO_REAL.md`](./AUDITORIA_BUGS_ESTADO_REAL.md) (o invoca `/resolver-auditoria`) antes de iniciar fixes; detalla qué bugs de `BUG-01`..`BUG-33` siguen rotos o parciales (P0: Laura en Movilidad `/sistema`; P1: traducción real `lang` + voz femenina `speak()`; P2: paridad restante).

---

## 2. Reglas por Alcance (`.github/instructions/`)

### 2.1 OpenCode, LiteLLM Local y Pipeline SambaNova (`applyTo: "**"`)

1. **Verificar o iniciar LiteLLM:**
   ```powershell
   curl.exe -s --max-time 3 http://127.0.0.1:4000/health/liveliness
   ```
   Si no responde:
   - Sesión interactiva con OpenCode y MCPs (`context7`, `supabase`, `playwright`): `.\start-opencode.ps1`
   - Solo proxy en segundo plano: `litellm --config .sambanova-eval/litellm_config.yaml --port 4000` *(tarda ~30–35 s en Windows en cargar módulos Python)*.
2. **Delegación acotada a OpenCode:**
   ```powershell
   $prompt | opencode run --standalone --model sambanova-local/gemini-flash-lite --auto
   ```
   - Mantener cada tarea enfocada y con lecturas acotadas (<150 líneas) para respetar `15 RPM / 250k TPM` y cuota diaria en `gemini-flash-lite`.
   - **Aliases documentados para OpenCode/LiteLLM:** `sambanova-local/gemini-flash-lite`, `sambanova-local/samba-instancia-1`, `sambanova-local/samba-instancia-2`, `sambanova-local/samba-instancia-3`, `sambanova-local/cerebras-llama-70b` y `sambanova-local/mistral-codestral`. Confirma que existan en la configuración activa antes de invocarlos: en la configuración local revisada, `samba-instancia-1/2/3` apuntan a Gemini, Cerebras y Mistral, y `sambanova-local/gemini-flash-lite` no aparece literalmente como `model_name`. No asumas que esos nombres identifican proveedores SambaNova.
   - **Fallbacks gratuitos en OpenCode ante HTTP 429:** `opencode/nemotron-3.5-lightning-free`, `opencode/flint-40b-free`, `opencode/iceman-free`, `opencode/seaglass-alpha-free`.
   - Revisar siempre `git diff` tras cada ejecución y validar con `node --check` / `npm run build:app`.
3. **Métricas del Pipeline SambaNova (`promptfoo`):**
   - Formato limpio en bloques de código sin relleno innecesario.
   - Integridad: no eliminar lógica, comentarios ni tipos existentes.
   - Manejo de errores: `try/catch` o validaciones de nulos en operaciones críticas/asíncronas.
   - Clean Code: funciones de responsabilidad única (<=30 líneas) y nombres descriptivos.
   - Cero dependencias fantasma: usar solo paquetes ya declarados en `package.json`.
   - Ejecución: `npx promptfoo@latest eval -c .sambanova-eval/promptfooconfig.yaml -o .sambanova-eval/results.json` (aislando archivo de salida/variables en carreras paralelas).
   - La configuración espera `.sambanova-eval/target_brief.md` y `.sambanova-eval/target_code.txt`; créalos solo para la tarea y no incluyas secretos.
   - LiteLLM es un proxy local, no garantiza procesamiento local: las solicitudes se envían a los proveedores remotos configurados. No envíes credenciales, datos sensibles ni código privado.

### 2.2 Backend Express y Supabase/Postgres (`applyTo: "services/gateway/**"`)

- **No romper ni relajar:**
  - `requireAdminSession` y verificación de sesiones/tokens en `src/routes/auth.js`, `src/lib/auth.js` y `src/parada/kioskAuth.js`.
  - Rate limiting configurado en el gateway.
  - Endpoint `/api/tts` usando `ASSEMBLYAI_API_KEY` y `TOTEM_ASSEMBLYAI_VOICE=aai-dalia`.
- Nunca devolver `err.stack` ni detalles internos de base de datos al cliente.
- Validar siempre archivos modificados con `node --check`.
- **Supabase / Postgres:**
  - Consultas parametrizadas (sin interpolación de entradas de usuario en SQL).
  - RLS habilitado y políticas explícitas por rol/tenant en toda tabla expuesta.
  - Migraciones idempotentes/reversibles sin bloqueos prolongados.
  - Índices en columnas usadas en `WHERE`, `JOIN` y claves foráneas; evitar N+1.
  - Auditar con el servidor MCP `supabase` (`get_advisors`, `list_tables`, `list_migrations`) tras cambios críticos.

### 2.3 Frontend `apps/routapp` (`applyTo: "apps/routapp/**"`)

- **Módulo Sistema activo:** editar `apps/routapp/src/modules/sistema/SistemaApp.jsx` (y scripts asociados en `public/sistema/js/*.js` cuando aplique). **No** editar `public/sistema/js/app.jsx` asumiendo que es la vista principal cargada por Vite (`index.tsx` importa `SistemaApp.jsx`).
- **Contexto `useApp()`:** al modificar componentes en `SistemaApp.jsx`, desestructurar explícitamente todas las variables usadas (`lang`, `setLang`, `user`, etc.) para evitar `ReferenceError`.
- **Servidor web (`apps/routapp/server.mjs`):** conservar el hardening HTTP/404 y la cabecera `Permissions-Policy: camera=(self), microphone=(self), geolocation=(self), payment=()`.
- **Verificación obligatoria:** ejecutar `npm run build:app` (y `node --check apps/routapp/server.mjs` si se modifica el servidor).

---

## 3. Prompts Reutilizables (`.github/prompts/`)

### 3.1 `/delegar-opencode`
1. Verificar `curl.exe -s --max-time 3 http://127.0.0.1:4000/health/liveliness` (si no responde, iniciar `litellm --config .sambanova-eval/litellm_config.yaml --port 4000`).
2. Preparar un prompt acotado indicando archivos, líneas (<150 líneas por lectura), criterio de aceptación y respeto de zonas protegidas.
3. Ejecutar `$prompt | opencode run --standalone --model sambanova-local/gemini-flash-lite --auto` (con fallback a `sambanova-local/samba-instancia-1` o `opencode/nemotron-3.5-lightning-free` ante `429`).
4. Revisar `git diff`, validar con `node --check` y `npm run build:app`.

### 3.2 `/verificar-y-desplegar`
1. `node --check` en archivos `.js`/`.mjs` modificados.
2. `npm run build:app`.
3. `npm run verify` (o con `$env:PORT='8099'; $env:ROUTAPP_GATEWAY_URL='http://127.0.0.1:8099'; npm run verify`).
4. `git diff HEAD -- | sonar analyze secrets --stdin` (si hay hallazgos, detenerse sin hacer push).
5. Solo con autorización explícita de despliegue, publica el destino autorizado; para un pull request, publica la rama de trabajo y no `main`.
6. Confirmar Quality Gate `OK` en SonarCloud (`Movi-Caracas_RoutApp-Integracion`, rama `main`).
7. Confirmar estado `SUCCESS` en Railway (`lucid-ambition`, `production`, servicios `routapp-web` y `routapp-gateway`).

### 3.3 `/revisar-sonar`
1. Consultar Quality Gate e issues abiertos de `Movi-Caracas_RoutApp-Integracion` (`main`) mediante MCP `sonarqube` o CLI `sonar`.
2. Priorizar **Security**, **Reliability** y **New Code** sin romper zonas protegidas.
3. Aplicar correcciones limpias y verificar con `node --check`, `npm run build:app`, `npm run verify` y `git diff HEAD -- | sonar analyze secrets --stdin`.

### 3.4 `/resolver-auditoria`
1. Lee [`docs/AUDITORIA_BUGS_ESTADO_REAL.md`](./AUDITORIA_BUGS_ESTADO_REAL.md) y ataca por bloques **P0 -> P1 -> P2** empezando por Laura en Movilidad (`/sistema`).
2. Respeta zonas protegidas y delega ediciones repetitivas con `/delegar-opencode` si hace falta ahorrar cuota.
3. Cierra cada bloque con `/verificar-y-desplegar`.

---

## 4. Servidores MCP Configurados (`.vscode/mcp.json`)

```json
{
  "inputs": [
    {
      "id": "testsprite-api-key",
      "type": "promptString",
      "description": "API Key de TestSprite MCP (se solicita en VS Code y no se guarda en Git)",
      "password": true
    }
  ],
  "servers": {
    "context7": {
      "type": "http",
      "url": "https://mcp.context7.com/mcp"
    },
    "railway": {
      "type": "http",
      "url": "https://mcp.railway.com"
    },
    "supabase": {
      "type": "http",
      "url": "https://mcp.supabase.com/mcp"
    },
    "sonarqube": {
      "type": "stdio",
      "command": "sonar",
      "args": ["run", "mcp"]
    },
    "playwright": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@playwright/mcp@latest"]
    },
    "testsprite": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@testsprite/testsprite-mcp@latest"],
      "env": {
        "API_KEY": "${input:testsprite-api-key}"
      }
    }
  }
}
```
