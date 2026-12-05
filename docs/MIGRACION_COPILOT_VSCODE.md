# Guía de Migración: Antigravity -> VS Code + GitHub Copilot

Este repositorio quedó configurado para continuar el desarrollo en **VS Code con GitHub Copilot (Agent Mode)** manteniendo los mismos servidores MCP, reglas de arquitectura, flujo con OpenCode/LiteLLM y checklist de despliegue.

---

## 1. Equivalencias de Configuración

| Antigravity | VS Code + GitHub Copilot | Ubicación en el repo |
| :--- | :--- | :--- |
| `mcp_config.json` + plugins MCP | MCP nativo de VS Code (`servers` + `inputs`) | [`.vscode/mcp.json`](../.vscode/mcp.json) |
| Reglas globales y protocolo de secretos | Instrucciones permanentes de Copilot | [`.github/copilot-instructions.md`](../.github/copilot-instructions.md) |
| `.agents/rules/*.md` | Instrucciones por alcance (`applyTo`) | [`.github/instructions/`](../.github/instructions/) |
| Skills / flujos repetitivos (`/`) | Prompts reutilizables de Copilot Chat | [`.github/prompts/`](../.github/prompts/) |
| Recomendaciones y ajustes IDE | Configuración del workspace | [`.vscode/settings.json`](../.vscode/settings.json), [`.vscode/extensions.json`](../.vscode/extensions.json) |
| Sesión local OpenCode + LiteLLM | Se mantiene idéntico | [`start-opencode.ps1`](../start-opencode.ps1) |

---

## 2. Pasos Únicos al Abrir el Repo en VS Code

1. **Activar GitHub Copilot en modo Agente:**
   - Instala/habilita `GitHub Copilot` y `GitHub Copilot Chat` (ya recomendadas en [`.vscode/extensions.json`](../.vscode/extensions.json)).
   - Inicia sesión con tu cuenta de GitHub en VS Code.
   - En el panel de **Chat** (`Ctrl+Alt+I`), cambia el selector inferior de *Ask* a **Agent**.

2. **Iniciar los servidores MCP en [`.vscode/mcp.json`](../.vscode/mcp.json):**
   - Abre [`.vscode/mcp.json`](../.vscode/mcp.json) (verás botones **Start** encima de cada servidor) o ejecuta en la paleta de comandos (`Ctrl+Shift+P`) **`MCP: List Servers`**:
     - **`context7`**: arranca directo sin login.
     - **`railway`** y **`supabase`**: al iniciarlos, VS Code abrirá tu navegador para completar el login **OAuth** de forma segura (sin guardar tokens en el repositorio).
     - **`sonarqube`**: ejecuta `sonar run mcp` usando el CLI ya autenticado en tu equipo.
     - **`playwright`**: ejecuta `npx -y @playwright/mcp@latest`.
     - **`testsprite`**: al iniciarlo por primera vez, VS Code te pedirá la `API_KEY` mediante un campo de contraseña seguro (`${input:testsprite-api-key}`). Puedes copiar tu clave actual desde `C:\Users\USUARIO\.gemini\config\mcp_config.json` **sin pegarla en ningún archivo del repo**.

3. **Usar los comandos rápidos (Prompts) en Copilot Chat:**
   - `/delegar-opencode` — Verifica LiteLLM y delega una edición acotada a OpenCode para ahorrar tokens de Copilot.
   - `/resolver-auditoria` — Lee [`docs/AUDITORIA_BUGS_ESTADO_REAL.md`](./AUDITORIA_BUGS_ESTADO_REAL.md) y resuelve los bugs pendientes (`P0 -> P1 -> P2`).
   - `/verificar-y-desplegar` — Ejecuta `node --check`, `npm run build:app`, `npm run verify`, `sonar analyze secrets`, push a `main` y verifica SonarCloud + Railway.
   - `/revisar-sonar` — Consulta issues y Quality Gate de `Movi-Caracas_RoutApp-Integracion` y guía la corrección.

4. **Prompt inicial recomendado en Copilot Chat (modo Agent):**
   > *"Lee `docs/AUDITORIA_BUGS_ESTADO_REAL.md` (o ejecuta `/resolver-auditoria`) y resuelve primero el bloque P0 (Laura en Movilidad)."*

---

## 3. Notas Opcionales

- **Usar estos MCPs también en otros repositorios:** en VS Code ejecuta `Ctrl+Shift+P` -> **`MCP: Open User Configuration`** y copia ahí el bloque `"servers"` (y `"inputs"` si usas TestSprite) de [`.vscode/mcp.json`](../.vscode/mcp.json).
- **OpenCode + LiteLLM sigue intacto:** puedes seguir ejecutando `.\start-opencode.ps1` en la terminal integrada de VS Code exactamente igual que antes.
- **Seguridad:** no pegues tokens ni el contenido de `.env` en archivos versionados. Ejecuta siempre `git diff | sonar analyze secrets --stdin` antes de subir cambios.
