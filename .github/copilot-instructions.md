# Instrucciones de Desarrollo — RoutApp-Integracion

Estas instrucciones aplican siempre en **GitHub Copilot (Agent Mode / Chat)** dentro de `RoutApp-Integracion`.

---

## 1. Protocolo Obligatorio de Secretos (SonarQube)

Antes de actuar sobre cualquier prompt o cambio:
- Verifica que no contenga API keys, tokens de acceso, contraseñas, claves privadas (SSH/PGP/TLS), connection strings con credenciales ni cookies/bearer tokens.
- Si detectas un posible secreto en un prompt, **detente de inmediato**, informa al usuario que puede estar expuesto en historial/logs y recomienda rotar la credencial en su origen.
- **Nunca subas `.env`, credenciales ni secretos a Git** (`.gitignore` ya excluye `.env`, `.env.local`, `.env.*.local` y `.sambanova-eval/`).
- Antes de hacer `git push`, valida los cambios con:
  ```powershell
  git diff | sonar analyze secrets --stdin
  ```

---

## 2. Arquitectura del Monorepo y Zonas Protegidas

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

---

## 3. Reglas de Terminal en Windows PowerShell 5.1

El entorno del repositorio corre en **Windows PowerShell 5.1**:
- **Prohibido usar `&&` o `||`** para encadenar comandos. Usa `;` y verifica `$LASTEXITCODE` o `$?`.
- **Prohibido asumir utilidades POSIX** (`head`, `tail`, `grep`, `sed`, `rm -rf`, `cat <<EOF`). Usa cmdlets de PowerShell (`Select-String`, `Get-Content -TotalCount`, `Remove-Item`) o `node -e`.
- Para sondeos HTTP locales usa `curl.exe -s --max-time 3` (evita `Invoke-WebRequest` sin `-UseBasicParsing` porque puede quedar colgado).

---

## 4. Flujo de Trabajo Híbrido (Copilot + DeepSeek Harness + LiteLLM)

- **Copilot (Agent Mode)** actúa como orquestador principal: diagnóstico, diseño, uso de servidores MCP (`context7`, `supabase`, `railway`, `sonarqube`, `playwright`, `testsprite`), verificación y despliegues.
- Para **ahorrar tokens/cuota de Copilot** en ediciones acotadas o repetitivas, delega cambios a **DeepSeek Harness** (`DSH_HOME=./.dsh`) conectado al proxy local **LiteLLM** (`http://127.0.0.1:4000`) usando `.\start-dsh.ps1` o el comando/prompt `/delegar-dsh`.
- Tras **cualquier** edición en JS/JSX/TS/TSX (propia o delegada), verifica que no existan variables indefinidas ni errores de compilación (`node --check`, `npx tsc --noEmit --allowJs --checkJs` cuando aplique, y `npm run build:app`).

---

## 5. Checklist Obligatorio Antes de Cerrar Cambios

Antes de dar por terminado un bloque de trabajo o un fix:

1. **Sintaxis JS/MJS:** ejecuta `node --check <archivo>` en cada `.js`/`.mjs` modificado.
2. **Build frontend:** `npm run build:app`.
3. **Suite de verificación:** `npm run verify`.
   - Si el puerto `8000` está ocupado localmente, ejecuta en puerto aislado:
     ```powershell
     $env:PORT='8099'; $env:ROUTAPP_GATEWAY_URL='http://127.0.0.1:8099'; npm run verify
     ```
4. **Escaneo de secretos:** `git diff | sonar analyze secrets --stdin` (debe reportar 0 hallazgos).
5. **Push a remoto:** `git push origin main`.
6. **SonarCloud Quality Gate (`OK`):** proyecto `Movi-Caracas_RoutApp-Integracion`, rama `main` (vía MCP `sonarqube` o `sonar quality-gate status -p Movi-Caracas_RoutApp-Integracion --branch main --format json`).
7. **Railway (`SUCCESS`):** proyecto `lucid-ambition` (`97e7750c-3aaf-4c72-beba-d14280a31f85`), ambiente `production` (`5e3965ac-6334-40b8-bc7f-3288ce2cc745`), verificar mediante MCP `railway` que ambos servicios queden en `SUCCESS`:
   - `rutapp-web` (`cd867a47-28fe-4a73-a19b-0448ad535788`)
   - `rutapp-gateway` (`d28cb7b8-8078-4ddd-a226-3be18abdc210`)

---

## 6. Backlog Prioritario Verificado (`Auditoria_Errores_Criticos.md`)

Consulta el reporte forense completo en [`docs/AUDITORIA_BUGS_ESTADO_REAL.md`](../docs/AUDITORIA_BUGS_ESTADO_REAL.md) (o invoca `/resolver-auditoria`) antes de iniciar fixes; detalla qué bugs de `BUG-01`..`BUG-33` siguen rotos o parciales (especialmente **Laura en Movilidad `/sistema`**, traducción real de `lang` en `/sistema`, y los huecos de paridad restantes).
