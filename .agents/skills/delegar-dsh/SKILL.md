---
name: delegar-dsh
description: Delegar una edición de código acotada a DeepSeek Harness + LiteLLM local (`DSH_HOME=./.dsh`) para ahorrar tokens de Copilot.
disable-model-invocation: true
---

Delega la tarea actual a **DeepSeek Harness** usando el proxy local **LiteLLM** (`http://127.0.0.1:4000`) o API directa (`DSH_HOME=./.dsh`), siguiendo `.github/instructions/dsh-litellm.instructions.md`:

1. Verifica en PowerShell si LiteLLM está activo (`DSH_HOME=./.dsh`):
   `curl.exe -s --max-time 3 http://127.0.0.1:4000/health/liveliness`
   Si no responde, inicia con `.\start-dsh.ps1` o levanta LiteLLM en segundo plano:
   `litellm --config .sambanova-eval/litellm_config.yaml --port 4000`
   y espera hasta que responda (tarda ~35 s en Windows).
2. Prepara un prompt acotado indicando exactamente los archivos, líneas (<150 líneas por lectura), criterio de aceptación y sin tocar secretos/Zonas Protegidas.
3. Ejecuta con DeepSeek Harness (`.\start-dsh.ps1` o comandos DSH apropiados).
4. **Protocolo obligatorio ante `429` / cuota agotada / `404` / `503` (PROHIBIDO resolverlo directamente con tokens propios):**
   a. Haz primero una prueba mínima para comprobar si el límite se restableció.
   b. Si sigue fallando, prueba en cascada todos los modelos disponibles en `.sambanova-eval/litellm_config.yaml` (`sambanova-local/gemini-flash-lite`, `sambanova-local/gemini-flash`, `sambanova-local/gemini-pro`, `sambanova-local/cerebras-llama-70b`, `sambanova-local/mistral-codestral`, `sambanova-local/mistral-small`, `sambanova-local/openrouter-nemotron-550b`, `sambanova-local/openrouter-gemma-31b`, `sambanova-local/github-gpt4o-mini`, `sambanova-local/github-deepseek-r1`, `sambanova-local/samba-instancia-2`, `sambanova-local/samba-instancia-3`) y DeepSeek Direct (`deepseek-chat`, `deepseek-reasoner`).
   c. Si **ningún** modelo responde, detén el trabajo y **lanza una alerta al usuario** pidiendo una nueva API gratuita o confirmación explícita para usar tokens del agente principal.
5. Inspecciona `git diff` y valida sintaxis/compilación (`node --check` y `npm run build:app`) antes de reportar el resultado.
