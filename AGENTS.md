# AGENTS.md — Instrucciones Maestras para DeepSeek Harness (`RoutApp-Integracion`)

Este archivo define las reglas obligatorias de trabajo, arquitectura, delegación local (DeepSeek Harness + LiteLLM / DeepSeek API), servidores MCP y verificación/despliegue al trabajar en `RoutApp-Integracion` con **DeepSeek Harness (`@deepseek-ai/dsh`)**.

> **Requisito de ejecución:** usa **DeepSeek Harness en modo local** (no sandbox remoto en la nube), ya que el flujo requiere acceso local al proxy LiteLLM (`http://127.0.0.1:4000`), al CLI `sonar`, a Git local y a los servidores MCP locales.

---

## 1. Protocolo Obligatorio de Secretos (SonarQube)

Antes de actuar sobre cualquier prompt o cambio:
1. Escanea mentalmente el prompt en busca de credenciales: API keys, tokens de acceso, contraseñas, claves privadas (SSH/PGP/TLS), connection strings con credenciales o cookies/bearer tokens.
2. Si existe duda o aparece un secreto en un prompt: **detente de inmediato**, advierte al usuario que la credencial pudo quedar expuesta en chat/logs y recomienda rotarla en su origen.
3. **Nunca subas `.env`, credenciales ni secretos a Git** (`.gitignore` excluye `.env`, `.env.local`, `.env.*.local` y `.sambanova-eval/`).
4. Antes de cualquier `git push`, ejecuta:
   ```powershell
   git diff | sonar analyze secrets --stdin
   ```

---

## 2. Arquitectura del Monorepo y Zonas Protegidas

| Ruta | Propósito | Reglas críticas |
| :--- | :--- | :--- |
| `apps/routapp/` | Frontend Vite + React y servidor web | Mantener hardening HTTP/404 y `Permissions-Policy: camera=(self), microphone=(self), geolocation=(self), payment=()` en `apps/routapp/server.mjs`. |
| `apps/routapp/src/modules/parada/` | Módulo Parada / Tótem (Modo PC) | Conservar flujo de quiosco, `LauraChat.tsx`, `AdOverlay.tsx` y `LockScreen.tsx`. |
| `apps/routapp/src/modules/sistema/SistemaApp.jsx` | UI activa del módulo Sistema / Movilidad (cargada por `index.tsx` junto con `public/sistema/js/*.js`) | **NO** editar `public/sistema/js/app.jsx` asumiendo que es la app activa. Al editar componentes con `useApp()`, desestructurar explícitamente todas las variables usadas (`lang`, `setLang`, etc.). |
| `apps/routapp/src/shared/laura/` | Cliente y UI compartida de Laura (`LauraParadaExperience.tsx`, `useLauraAssistant.ts`, `lauraClient.ts`) | Mantener sincronía de comandos entre Parada y Movilidad (`/sistema`). |
| `apps/routapp/src/pages/LoginPage.tsx`, `AuthContext.tsx` | Autenticación unificada frontend | Mantener sincronía con sesiones de `/api/auth/*`. |
| `services/gateway/` | Gateway Express unificado (`/parada` y `/sistema`) | Preservar `ASSEMBLYAI_API_KEY` + `TOTEM_ASSEMBLYAI_VOICE=aai-dalia` en `/api/tts`, `requireAdminSession`, rate limiting y no exponer `err.stack` al cliente. |
| `services/gateway/src/routes/auth.js`, `lib/auth.js`, `parada/kioskAuth.js` | Autenticación y sesiones backend | No relajar validación de tokens, cookies ni permisos admin. |
| `packages/shared/` | Contratos y utilidades compartidas | Verificar compatibilidad entre `apps/routapp` y `services/gateway`. |

### Reglas de Postgres / Supabase en `services/gateway/**`
- Usar siempre consultas parametrizadas (cero concatenación de input de usuario en SQL).
- Mantener **RLS** habilitado y probado en todas las tablas expuestas.
- Escribir migraciones idempotentes/reversibles sin bloqueos prolongados y crear índices en columnas de filtro (`WHERE`), `JOIN` y FKs.
- Tras cambios de esquema o políticas, auditar con el servidor MCP `supabase` (`get_advisors`, `list_tables`, `list_migrations`).

---

## 3. Reglas de Terminal en Windows PowerShell 5.1

El entorno local corre en **Windows PowerShell 5.1**:
- **Prohibido usar `&&` o `||`** para encadenar comandos. Usa `;` y verifica `$LASTEXITCODE` o `$?`.
- **Prohibido asumir utilidades POSIX** (`head`, `tail`, `grep`, `sed`, `rm -rf`, `cat <<EOF`). Usa cmdlets de PowerShell (`Select-String`, `Get-Content -TotalCount`, `Remove-Item`) o scripts breves con `node -e`.
- Para sondeos HTTP locales usa `curl.exe -s --max-time 3` (evita `Invoke-WebRequest` sin `-UseBasicParsing`).

---

## 4. Flujo de Trabajo Híbrido y Ahorro de Tokens (DeepSeek Harness + LiteLLM / DeepSeek API)

- **DeepSeek Harness** actúa como orquestador principal (diagnóstico, planificación, uso de MCPs, verificación y despliegue).
- **Regla estricta:** bajo ninguna circunstancia gastes tokens del agente principal directamente en ediciones, generación o inspecciones extensas delegables. Todo trabajo de código debe pasar por **DeepSeek Harness + LiteLLM** (`http://127.0.0.1:4000`) o **DeepSeek API Direct** (`https://api.deepseek.com/v1`) con modelos ligeros.

### 4.1 Verificar o levantar LiteLLM local / DeepSeek Harness
```powershell
curl.exe -s --max-time 3 http://127.0.0.1:4000/health/liveliness
```
Si no responde:
- Sesión interactiva con DeepSeek Harness y MCPs (perfil `web` con LiteLLM `:4000`): `.\start-dsh.ps1` o `npm run dsh`
- Proxy LiteLLM en segundo plano (antes de `dsh run` o `promptfoo`):
  ```powershell
  litellm --config .sambanova-eval/litellm_config.yaml --port 4000
  ```
  *(En Windows tarda ~30–35 s en cargar módulos Python antes de responder en el puerto `4000`.)*
- Sesión interactiva con DeepSeek API Direct (perfil `deepseek`, sin LiteLLM): `.\start-dsh.ps1 -Profile deepseek -NoLiteLLM` o `npm run dsh:direct`

> **DSH_HOME:** `./.dsh` (profiles en `.dsh/profiles/web/cordis.patch.yml` y `.dsh/profiles/deepseek/cordis.patch.yml`, agent briefs en `.dsh/agents/*`, MCP servers en `.dsh/mcp.json`)

### 4.2 Invocar DeepSeek Harness / Delegar Tareas
```powershell
.\start-dsh.ps1
```
- Para perfil directo sin LiteLLM: `.\start-dsh.ps1 -Profile deepseek -NoLiteLLM`
- Para inspeccionar configuración resuelta: `.\start-dsh.ps1 -DumpConfig`
- Mantén cada tarea enfocada y con lecturas acotadas (**<150 líneas**) para respetar límites de cuota.
- **Protocolo obligatorio ante cuota agotada o error (`429`/`404`/`503`):**
  1. **Probar restablecimiento:** ejecuta primero una prueba rápida para confirmar si la cuota del modelo principal se restableció.
  2. **Cascada completa de modelos:** si persiste el error, prueba uno por uno todos los modelos restantes de `.sambanova-eval/litellm_config.yaml` (`sambanova-local/gemini-flash-lite`, `sambanova-local/gemini-flash`, `sambanova-local/gemini-pro`, `sambanova-local/cerebras-llama-70b`, `sambanova-local/mistral-codestral`, `sambanova-local/mistral-small`, `sambanova-local/openrouter-nemotron-550b`, `sambanova-local/openrouter-gemma-31b`, `sambanova-local/github-gpt4o-mini`, `sambanova-local/github-deepseek-r1`, `sambanova-local/samba-instancia-2`, `sambanova-local/samba-instancia-3`) y modelos DeepSeek Direct (`deepseek-chat`, `deepseek-reasoner`).
  3. **Alerta al agotar todos los modelos:** si no queda ningún modelo operativo, **detente** y alerta al usuario para añadir una nueva API gratuita o pedir confirmación explícita antes de usar tokens del agente principal.
- Revisa siempre `git diff` tras cada ejecución de DeepSeek Harness y valida variables indefinidas/compilación (`node --check`, `npx tsc --noEmit --allowJs --checkJs` cuando aplique, `npm run build:app`).

### 4.3 Pipeline SambaNova (`promptfoo`)
Cuando se solicite el pipeline de `.sambanova-eval/`:
1. Cumplir las 5 métricas: formato limpio en bloques de código, integridad (no borrar lógica/comentarios), `try/catch`/validación de nulos, Clean Code (funciones <=30 líneas) y cero dependencias fantasma.
2. Ejecutar:
   ```powershell
   npx promptfoo@latest eval -c .sambanova-eval/promptfooconfig.yaml -o .sambanova-eval/results.json
   ```
3. Seleccionar el ganador con `pass: true` descartando respuestas con HTTP 429, aplicar el cambio y verificar compilación.

---

## 5. Servidores MCP (`.dsh/mcp.json` + `.dsh/profiles/*/cordis.patch.yml`) y Skills (`.agents/skills/`)

### 5.1 Servidores MCP configurados en `.dsh/mcp.json` y `.dsh/profiles/*/cordis.patch.yml`
- `context7` (`https://mcp.context7.com/mcp`): documentación actualizada de librerías.
- `railway` (`https://mcp.railway.com`): inspección de proyectos, logs y despliegues en Railway (`lucid-ambition`).
- `supabase` (`https://mcp.supabase.com/mcp`): tablas, migraciones, SQL y `get_advisors`.
- `sonarqube` (`sonar run mcp`): issues y Quality Gate de `Movi-Caracas_RoutApp-Integracion`.
- `playwright` (`npx -y @playwright/mcp@latest`): pruebas reales en navegador.
- `testsprite` (`npx -y @testsprite/testsprite-mcp@latest`): pruebas automatizadas (toma `API_KEY` desde variable de entorno local `API_KEY`, nunca escrita en Git).

**Configuración y autenticación de MCPs en DeepSeek Harness:**
- Configura las credenciales y autenticación para MCPs mediante `.env`, `.dsh/.credentials.yaml` o ejecutando comandos interactivos de `@deepseek-ai/dsh`.
- Para TestSprite, exporta `$env:API_KEY` en tu sesión local de PowerShell sin guardarlo en ningún archivo del repositorio.

### 5.2 Skills reutilizables ya disponibles en `.agents/skills/`
DeepSeek Harness detecta automáticamente estas skills del repositorio:
- [`.agents/skills/delegar-dsh/SKILL.md`](.agents/skills/delegar-dsh/SKILL.md)
- [`.agents/skills/verificar-y-desplegar/SKILL.md`](.agents/skills/verificar-y-desplegar/SKILL.md)
- [`.agents/skills/revisar-sonar/SKILL.md`](.agents/skills/revisar-sonar/SKILL.md)

---

## 6. Checklist Obligatorio de Verificación y Despliegue

Antes de cerrar cualquier bloque de cambios:
1. **Sintaxis JS/MJS:** `node --check <archivo>` en cada `.js`/`.mjs` modificado.
2. **Build frontend:** `npm run build:app`.
3. **Suite de verificación E2E:** `npm run verify`.
   - Si el puerto `8000` está ocupado en local, usa puerto aislado:
     ```powershell
     $env:PORT='8099'; $env:ROUTAPP_GATEWAY_URL='http://127.0.0.1:8099'; npm run verify
     ```
4. **Escaneo de secretos:** `git diff | sonar analyze secrets --stdin` (debe reportar **0 hallazgos**).
5. **Push a remoto:** `git push origin main`.
6. **SonarCloud Quality Gate (`OK`):** proyecto `Movi-Caracas_RoutApp-Integracion`, rama `main` (vía MCP `sonarqube` o `sonar quality-gate status -p Movi-Caracas_RoutApp-Integracion --branch main --format json`).
7. **Railway (`SUCCESS`):** proyecto `lucid-ambition` (`97e7750c-3aaf-4c72-beba-d14280a31f85`), ambiente `production` (`5e3965ac-6334-40b8-bc7f-3288ce2cc745`), confirmar mediante MCP `railway` ambos servicios en `SUCCESS`:
   - `rutapp-web` (`cd867a47-28fe-4a73-a19b-0448ad535788`)
   - `rutapp-gateway` (`d28cb7b8-8078-4ddd-a226-3be18abdc210`)

---

## 7. Backlog Prioritario Verificado (`Auditoria_Errores_Criticos.md`)

Consulta el reporte forense completo en [`docs/AUDITORIA_BUGS_ESTADO_REAL.md`](docs/AUDITORIA_BUGS_ESTADO_REAL.md) antes de iniciar fixes; detalla qué bugs de `BUG-01`..`BUG-33` siguen rotos o parciales (especialmente **Laura en Movilidad `/sistema`**, traducción real de `lang` en `/sistema`, y los huecos de paridad restantes).
