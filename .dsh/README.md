# Directorio `.dsh/` — Configuración DeepSeek Harness (`@deepseek-ai/dsh`) para RutApp

Este directorio aisla toda la configuración de **DeepSeek Harness (`@deepseek-ai/dsh`)** dentro del repositorio (`./.dsh/`), sin tocar `~/.dsh/` ni instalaciones globales de npm.

---

## Estructura

```
.dsh/
├── .credentials.example.yaml   # Plantilla de credenciales (copiar a .credentials.yaml)
├── .credentials.yaml           # **Gitignored** — credenciales reales aquí
├── profiles/
│   ├── web/
│   │   └── cordis.patch.yml    # Perfil "web": LiteLLM local + DeepSeek directo + MCPs
│   └── deepseek/
│       └── cordis.patch.yml    # Perfil "deepseek": solo DeepSeek directo + MCPs
├── mcp.json                    # Configuración MCP generada/usada por DSH
└── agents/                     # Agentes DSH (si se añaden)
```

---

## Perfiles disponibles

| Perfil | Proveedores LLM | MCPs | Uso típico |
|--------|-----------------|------|------------|
| `web` (default) | LiteLLM local (`http://127.0.0.1:4000/v1`) + DeepSeek directo | SonarQube, Playwright, TestSprite, Context7, Supabase, Railway | Desarrollo híbrido con proxy local (ahorro de tokens) |
| `deepseek` | Solo DeepSeek directo (`https://api.deepseek.com/v1`) | Mismos 6 MCPs | Cuando no hay LiteLLM local o se prefiere API directa |

---

## Ejecución

### 1. Perfil `web` (LiteLLM local + DeepSeek) — **recomendado**
```powershell
.\start-dsh.ps1
```
- Levanta LiteLLM en `http://127.0.0.1:4000` si no responde (usa `.sambanova-eval/litellm_config.yaml`).
- Inicia DSH con perfil `web` y reenvía argumentos extra a `dsh`.

### 2. Perfil `deepseek` (solo API directa DeepSeek)
```powershell
.\start-dsh.ps1 -Profile deepseek -NoLiteLLM
```
- No verifica ni levanta LiteLLM.
- Usa `DEEPSEEK_API_KEY` del entorno / `.env` / `.dsh/.credentials.yaml`.

### 3. Volcar configuración resuelta (debug)
```powershell
.\start-dsh.ps1 -DumpConfig
```

---

## Variables de entorno relevantes

| Variable | Origen | Descripción |
|----------|--------|-------------|
| `DEEPSEEK_API_KEY` | `.env` / `.dsh/.credentials.yaml` / entorno | Clave API DeepSeek (requerida para proveedor `deepseek-direct`) |
| `LITELLM_MASTER_KEY` | `.env` / `.dsh/.credentials.yaml` / entorno | Clave maestra proxy LiteLLM (default `sk-no-key-required`) |
| `API_KEY` | Entorno de usuario Windows | Clave TestSprite (nunca en Git) |
| `DSH_HOME` | **Fijado por el script** a `.\.dsh` | Directorio home aislado de DSH |

---

## Skills y agentes reutilizables

- Skills del repo: `.agents/skills/` (delegar-dsh, verificar-y-desplegar, revisar-sonar)
- Agentes DSH: `.dsh/agents/` (se cargan automáticamente vía `agent-skills-config`)


## Fuente de la verdad de Servidores MCP

- .dsh/mcp.json y los parches de perfil en .dsh/profiles/*/cordis.patch.yml actúan como la configuración MCP autorizada y consumida por **DeepSeek Harness** (DSH_HOME=./.dsh).
- El archivo .mcp.json en la raíz del repositorio refleja exactamente los mismos 6 servidores (sin secretos) para su uso en otros editores y agentes compatibles.
