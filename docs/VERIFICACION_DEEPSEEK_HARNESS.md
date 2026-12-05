# Prompt de Verificación Inicial para DeepSeek Harness (`RutApp-Integracion`)

> Copia y pega el bloque siguiente directamente en **DeepSeek Harness** (`.\start-dsh.ps1` o `npx @deepseek-ai/dsh web`) para comprobar en una sola pasada que todas las conexiones, subagentes, APIs, MCPs, GitHub, Supabase, Railway y SonarQube funcionan correctamente desde este repositorio.

---

```markdown
Eres el agente orquestador en **DeepSeek Harness** dentro del repositorio `RoutApp-Integracion` (**RutApp**).
Ejecuta una **auditoría de verificación inicial en modo solo lectura** (no modifiques archivos del repositorio ni despliegues nada) para confirmar que puedes trabajar exactamente con el mismo flujo del equipo.

### Reglas estrictas durante esta verificación
1. **Cero exposición de secretos:** NUNCA imprimas, leas completo ni muestres valores de `.env`, `.dsh/.credentials.yaml`, tokens, API keys, contraseñas o headers de autorización. Para verificar variables de entorno, reporta únicamente si existen (`CONFIGURADA` / `FALTA`).
2. **Windows PowerShell 5.1:** si ejecutas comandos de shell, usa `;` (nunca `&&` ni `||`) y cmdlets nativos o `curl.exe -s --max-time 3`.
3. **Evidencia real:** no marques ningún punto como `OK` sin haber observado su salida real en esta sesión. Si algo falla o requiere autenticación OAuth/API key, repórtalo como `PENDIENTE` o `ERROR` indicando el paso exacto para activarlo.

---

### Checklist de comprobaciones que debes ejecutar

#### 1. Contexto, Reglas, Skills y Agentes locales
- Lee `AGENTS.md`, `.dsh/README.md`, `.dsh/mcp.json` y lista `.dsh/profiles/*/cordis.patch.yml`, `.dsh/agents/` y `.agents/skills/`.
- Confirma que entiendes y respetas:
  - El protocolo de secretos (`sonar analyze secrets`).
  - Las **Zonas Protegidas** (`apps/routapp/server.mjs`, `apps/routapp/src/modules/sistema/SistemaApp.jsx` vs `public/sistema/js/app.jsx`, `shared/laura/`, `services/gateway/src/routes/auth.js`, `lib/auth.js`, `parada/kioskAuth.js`, `parada/tts.js`).
  - Los 4 roles/briefs en `.dsh/agents/` (`frontend.md`, `gateway.md`, `qa.md`, `reviewer.md`) y las skills en `.agents/skills/` (`delegar-dsh`, `revisar-sonar`, `verificar-y-desplegar`).

#### 2. Subagentes de IA, Modelos y APIs (LiteLLM `:4000` / DeepSeek Direct)
- Comprueba en PowerShell qué variables de API existen en `.env` o en el proceso **solo devolviendo nombre + booleano** (sin mostrar ningún valor), por ejemplo con Node:
  `node -e "const fs=require('fs'); const keys=['GEMINI_API_KEY','CEREBRAS_API_KEY','MISTRAL_API_KEY','OPENROUTER_API_KEY','GITHUB_TOKEN','DEEPSEEK_API_KEY','ASSEMBLYAI_API_KEY','SUPABASE_SERVICE_ROLE_KEY','API_KEY']; const txt=fs.existsSync('.env')?fs.readFileSync('.env','utf8'):''; for(const k of keys){ const hasEnv=Boolean(process.env[k]); const hasFile=new RegExp('^'+k+'=.+','m').test(txt); console.log(k, {env:hasEnv, dotenv:hasFile}); }"`
- Verifica si el proxy **LiteLLM** está vivo y qué modelos expone:
  - `curl.exe -s --max-time 3 http://127.0.0.1:4000/health/liveliness`
  - `curl.exe -s --max-time 5 http://127.0.0.1:4000/v1/models`
- Comprueba que los perfiles `.dsh/profiles/web/cordis.patch.yml` y `.dsh/profiles/deepseek/cordis.patch.yml` son accesibles y prueba invocar o comprobar tu capacidad de delegación con un subagente ligero / worker de lectura.

#### 3. Conexión Git y GitHub
- Ejecuta:
  - `git status --short`
  - `git remote -v`
  - `git branch -vv`
  - `git log -n 3 --oneline`
- Confirma conectividad con el remoto `origin` (`git ls-remote --heads origin main`).

#### 4. SonarQube / SonarCloud (`Movi-Caracas_RoutApp-Integracion`)
- Prueba tanto el **MCP `sonarqube`** (si está montado en tu sesión) como el CLI local `sonar`:
  - `sonar --version`
  - `sonar quality-gate status -p Movi-Caracas_RoutApp-Integracion --branch main --format json`
  - Prueba rápida del escáner de secretos por stdin: `"hola mundo" | sonar analyze secrets --stdin`
- Verifica que el Quality Gate de `main` esté en `OK`.

#### 5. Supabase (`rmsevetgfqeiiqxspirb`)
- Usando el **MCP `supabase`**:
  - Lista proyectos (`list_projects`) o inspecciona `rmsevetgfqeiiqxspirb`.
  - Lista tablas (`list_tables`) y migraciones (`list_migrations`).
  - Ejecuta una consulta de solo lectura segura en `execute_sql`: `SELECT rol, es_parada, count(*) FROM public.movi_users GROUP BY rol, es_parada ORDER BY rol;`
  - Ejecuta `get_advisors` (`security`) y resume si hay avisos críticos.

#### 6. Railway (`lucid-ambition` / `production`)
- Usando el **MCP `railway`**:
  - Verifica identidad / workspace (`whoami` o `list-projects`).
  - Inspecciona en el proyecto `97e7750c-3aaf-4c72-beba-d14280a31f85` (ambiente `production` `5e3965ac-6334-40b8-bc7f-3288ce2cc745`) el estado del último despliegue de ambos servicios:
    - `rutapp-web` (`cd867a47-28fe-4a73-a19b-0448ad535788`)
    - `rutapp-gateway` (`d28cb7b8-8078-4ddd-a226-3be18abdc210`)
- Verifica por HTTP los endpoints vivos de producción:
  - `curl.exe -s --max-time 5 https://rutapp-gateway-production.up.railway.app/health`
  - `curl.exe -s --max-time 5 https://rutapp-web-production.up.railway.app/healthz`

#### 7. Otros MCPs configurados (`context7`, `playwright`, `testsprite`)
- Comprueba que los servidores MCP `context7`, `playwright` y `testsprite` aparezcan cargados o disponibles en tu entorno:
  - Si `context7` responde, haz una consulta mínima (`resolve-library-id` sobre `react` o `express`).
  - Indica si `playwright` y `testsprite` (`API_KEY`) están listos o requieren login/variable local.

#### 8. Toolchain Local de Compilación y Scripts
- Comprueba versiones y sintaxis sin alterar archivos:
  - `node -v` y `npm -v`
  - `node --check apps/routapp/server.mjs`
  - `node --check services/gateway/src/server.js`
  - `node scripts/validate_configs.mjs --help`
  - `node scripts/summarize_error_logs.mjs --help`

---

### Formato obligatorio de tu respuesta final
Devuelve un informe breve en español con:
1. **Tabla de Estado (`OK` | `PARCIAL` | `FALTA_AUTH` | `ERROR`)** para cada bloque:
   - Contexto / Zonas Protegidas / Agentes `.dsh/agents/`
   - LiteLLM (`:4000`) + APIs de modelos / `DEEPSEEK_API_KEY`
   - Git / GitHub (`Movi-Caracas/RoutApp-Integracion`)
   - SonarCloud (`Movi-Caracas_RoutApp-Integracion`) + `sonar` CLI
   - Supabase (`rmsevetgfqeiiqxspirb`)
   - Railway (`rutapp-web` y `rutapp-gateway` en `production`)
   - MCPs auxiliares (`context7`, `playwright`, `testsprite`)
   - Toolchain Node/Scripts locales
2. **Lista corta de bloqueos o credenciales faltantes** (si alguna API key o login OAuth de MCP falta por activar en DSH).
3. **Confirmación final:** `LISTO PARA TRABAJAR` o `BLOQUEADO POR: <detalle>`.
```
