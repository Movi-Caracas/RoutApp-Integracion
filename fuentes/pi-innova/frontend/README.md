# RutApp Parada

Interfaz de **RutApp Parada**: el tótem/parada inteligente de RutApp para información de transporte, orientación urbana y asistencia interactiva.

Este paquete forma parte del monorepo RutApp.

## Desarrollo

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run preview
```

## Configuración de entorno

Copia `.env.example` a `.env.local` y ajusta los valores necesarios.

### Ollama (local/cloud)

La app incluye soporte de configuración para Ollama local/self-hosted y Ollama Cloud mediante variables Vite:

| Variable | Descripción | Ejemplo |
|---|---|---|
| `VITE_OLLAMA_BASE_URL` | URL base de Ollama local/self-hosted | `http://localhost:11434` |
| `VITE_OLLAMA_MODEL` | Modelo local por defecto | `llama3.2` |
| `VITE_OLLAMA_CLOUD_URL` | URL base de Ollama Cloud (opcional) | `https://ollama.com` |
| `VITE_OLLAMA_CLOUD_MODEL` | Modelo en Ollama Cloud (opcional) | `gpt-oss:120b` |
| `VITE_OLLAMA_API_KEY` | API key para Ollama Cloud (opcional) | `...` |

La configuración se centraliza en `src/lib/ollama.ts`. Si se proporcionan `VITE_OLLAMA_CLOUD_URL` y `VITE_OLLAMA_API_KEY`, `resolveOllamaEndpoint()` prioriza el endpoint cloud; en caso contrario usa la configuración local.

## Branding

Los assets de marca de RutApp se ubican en `public/assets/` (`RutApp-Large.png`, `RutApp-Icon.png`).
