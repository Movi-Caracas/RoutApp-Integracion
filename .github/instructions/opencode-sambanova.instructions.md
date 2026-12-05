---
applyTo: "**"
description: "Reglas operativas para delegar ediciones a OpenCode, LiteLLM local y pipeline SambaNova/promptfoo."
---

# Arranque del Ecosistema Local (LiteLLM + OpenCode) y Pipeline SambaNova

## 1. Verificar o Iniciar LiteLLM

Antes de invocar **OpenCode** o **promptfoo**, comprueba el proxy local (`http://127.0.0.1:4000/health/liveliness`) con `curl.exe`:

```powershell
curl.exe -s --max-time 3 http://127.0.0.1:4000/health/liveliness
```

Si no responde:
- Sesión interactiva con OpenCode y MCPs (`context7`, `supabase`, `playwright`):
  ```powershell
  .\start-opencode.ps1
  ```
- Solo proxy en segundo plano (antes de `opencode run` o `promptfoo`):
  ```powershell
  litellm --config .sambanova-eval/litellm_config.yaml --port 4000
  ```
  *(En Windows tarda ~30–35 s en cargar módulos Python antes de escuchar en el puerto `4000`.)*

## 2. Delegación Acotada a OpenCode

- **Prohibición estricta:** bajo ninguna circunstancia uses tokens del agente principal directamente para editar o inspeccionar en exceso cuando la tarea pueda delegarse a **OpenCode + LiteLLM** o a subagentes ligeros (`flash_lite`).
- Invoca por stdin en PowerShell:
  ```powershell
  $prompt | opencode run --standalone --model sambanova-local/gemini-flash-lite --auto
  ```
- Mantén cada tarea enfocada y con lecturas acotadas (<150 líneas) para respetar los límites de cuota (`15 RPM / 250k TPM` y cuota diaria en `gemini-flash-lite`).
- **Protocolo obligatorio ante HTTP `429`, cuota agotada o `404`/`503`:**
  1. **Re-prueba primero** si el límite de la API ya se restableció.
  2. Si persiste el fallo, **prueba en cascada todos los modelos restantes** hasta agotar la lista completa:
     - LiteLLM local (`.sambanova-eval/litellm_config.yaml`): `sambanova-local/gemini-flash-lite`, `sambanova-local/gemini-flash`, `sambanova-local/gemini-pro`, `sambanova-local/cerebras-llama-70b`, `sambanova-local/mistral-codestral`, `sambanova-local/mistral-small`, `sambanova-local/openrouter-nemotron-550b`, `sambanova-local/openrouter-gemma-31b`, `sambanova-local/github-gpt4o-mini`, `sambanova-local/github-deepseek-r1`, `sambanova-local/samba-instancia-2`, `sambanova-local/samba-instancia-3`.
     - Modelos gratuitos de OpenCode: `opencode/nemotron-3.5-lightning-free`, `opencode/flint-40b-free`, `opencode/iceman-free`, `opencode/seaglass-alpha-free`.
  3. Si **ningún** modelo externo queda disponible, **detente y lanza una alerta** al usuario para añadir una nueva API gratuita o solicitar confirmación explícita antes de gastar tokens del agente principal.
- Revisa siempre `git diff` tras cada ejecución de OpenCode y valida con `node --check` / `npm run build:app`.

## 3. Métricas del Pipeline SambaNova (`promptfoo`)

Cuando se solicite usar el pipeline `.sambanova-eval/`:
1. **Formato limpio** con bloques de código sin relleno innecesario.
2. **Integridad:** no eliminar lógica, comentarios ni tipos existentes.
3. **Manejo de errores:** `try/catch` o validaciones de nulos en operaciones críticas/asíncronas.
4. **Clean Code:** funciones de responsabilidad única (<=30 líneas) y nombres descriptivos.
5. **Cero dependencias fantasma:** usar solo paquetes ya declarados en `package.json`.
6. Ejecutar carrera paralela con:
   ```powershell
   npx promptfoo@latest eval -c .sambanova-eval/promptfooconfig.yaml -o .sambanova-eval/results.json
   ```
   Si corre en paralelo multi-agente, aislar salida y variables (`-o .sambanova-eval/results_<agente>.json`, `--var codigo=file://target_code_<agente>.txt`), descartar respuestas con HTTP 429 y aplicar la solución con `pass: true` más limpia.
