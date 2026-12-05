---
mode: 'agent'
description: 'Delegar una edición de código acotada a DeepSeek Harness + LiteLLM local (`DSH_HOME=./.dsh`) para ahorrar tokens.'
---

Delega la tarea actual a **DeepSeek Harness** usando el proxy local **LiteLLM** (`http://127.0.0.1:4000`) o DeepSeek API Directa (`DSH_HOME=./.dsh`), siguiendo `.github/instructions/dsh-litellm.instructions.md`:

1. Verifica en PowerShell si LiteLLM está activo (`DSH_HOME=./.dsh`):
   `curl.exe -s --max-time 3 http://127.0.0.1:4000/health/liveliness`
   Si no responde, inicia con `.\start-dsh.ps1` o levanta LiteLLM en segundo plano:
   `litellm --config .sambanova-eval/litellm_config.yaml --port 4000`
   y espera hasta que responda (tarda ~35 s en Windows).
2. Prepara un prompt acotado indicando exactamente los archivos, líneas (<150 líneas por lectura), criterio de aceptación y sin tocar secretos/Zonas Protegidas.
3. Ejecuta con DeepSeek Harness (`.\start-dsh.ps1`). Si devuelve `429` o falla por cuota, prueba en cascada con los demás modelos configurados en LiteLLM o `-Profile deepseek -NoLiteLLM`.
4. Inspecciona `git diff` y valida sintaxis/compilación (`node --check` y `npm run build:app`) antes de reportar el resultado.
