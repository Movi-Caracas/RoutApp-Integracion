/**
 * Configuración de Ollama para RutApp Parada.
 *
 * Soporta despliegues locales y Ollama Cloud. Los valores se leen de
 * variables Vite (VITE_*) y tienen defaults seguros para desarrollo local.
 */

export interface OllamaConfig {
  /** URL base de Ollama local/self-hosted (ej. http://localhost:11434) */
  baseUrl: string;
  /** Modelo local/self-hosted por defecto */
  model: string;
  /** URL base de Ollama Cloud (opcional) */
  cloudUrl: string;
  /** Modelo en Ollama Cloud (opcional) */
  cloudModel: string;
  /** API key para Ollama Cloud (opcional) */
  apiKey: string;
}

const env = import.meta.env;

export const ollamaConfig: OllamaConfig = {
  baseUrl: (env.VITE_OLLAMA_BASE_URL as string | undefined)?.trim() || 'http://localhost:11434',
  model: (env.VITE_OLLAMA_MODEL as string | undefined)?.trim() || 'llama3.2',
  cloudUrl: (env.VITE_OLLAMA_CLOUD_URL as string | undefined)?.trim() || '',
  cloudModel: (env.VITE_OLLAMA_CLOUD_MODEL as string | undefined)?.trim() || '',
  apiKey: (env.VITE_OLLAMA_API_KEY as string | undefined)?.trim() || '',
};

export const hasOllamaCloudConfig = Boolean(ollamaConfig.cloudUrl && ollamaConfig.apiKey);

/** URL y modelo efectivos: prefiere cloud cuando está configurado. */
export function resolveOllamaEndpoint(): { url: string; model: string; cloud: boolean; apiKey: string } {
  if (hasOllamaCloudConfig) {
    return {
      url: ollamaConfig.cloudUrl.replace(/\/$/, ''),
      model: ollamaConfig.cloudModel || ollamaConfig.model,
      cloud: true,
      apiKey: ollamaConfig.apiKey,
    };
  }
  return {
    url: ollamaConfig.baseUrl.replace(/\/$/, ''),
    model: ollamaConfig.model,
    cloud: false,
    apiKey: '',
  };
}
