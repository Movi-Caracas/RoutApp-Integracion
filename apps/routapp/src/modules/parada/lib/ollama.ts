/**
 * Cliente seguro de chat para RoutApp Parada.
 * Todas las consultas de IA pasan exclusivamente por POST /api/chat en el Gateway;
 * no se exponen claves ni endpoints privados de Ollama en el frontend.
 */
import { sendChat, type ChatMessage } from './api';

export interface ParadaChatOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function askLauraViaGateway(
  mensajes: ChatMessage[],
  opts?: ParadaChatOptions,
): Promise<{ respuesta: string; modelo: string }> {
  return sendChat(mensajes, opts);
}
