/**
 * IA Mayor (Orquestadora) de Movi-Caracas.
 * Enruta peticiones JSON hacia los 5 subagentes especializados y valida respuestas.
 */
import crypto from 'node:crypto';
import { cacheGet } from '../../backend/src/lib/redis.js';
import { GeoAgent } from '../subagents/geoAgent.js';
import { DataAgent } from '../subagents/dataAgent.js';
import { UXAgent } from '../subagents/uxAgent.js';
import { QA_MonitorAgent } from '../subagents/qaMonitorAgent.js';
import { DevAgent } from '../subagents/devAgent.js';

const AGENTS = {
  GeoAgent,
  DataAgent,
  UXAgent,
  QA_MonitorAgent,
  DevAgent
};

export async function get_session_context(user_id) {
  if (!user_id) return null;
  return cacheGet(`session:${user_id}`);
}

export function validate_output_schema(data, requiredKeys = []) {
  if (data === null || data === undefined) return false;
  if (!requiredKeys.length) return true;
  return requiredKeys.every((key) => Object.prototype.hasOwnProperty.call(data, key));
}

export function handle_fallback_error(error_log) {
  return {
    retry: Boolean(error_log?.transient),
    fallback_action: error_log?.transient ? 'retry_with_backoff' : 'escalate_to_manual_review',
    message: error_log?.message || 'Error desconocido en subagente.'
  };
}

export async function route_task_to_agent(agent_id, payload) {
  const agent = AGENTS[agent_id];
  if (!agent) throw new Error(`Subagente desconocido: ${agent_id}`);

  const handler = agent[payload?.skill];
  if (typeof handler !== 'function') {
    throw new Error(`Skill "${payload?.skill}" no disponible en ${agent_id}`);
  }
  return handler(payload.parameters || {});
}

export async function orchestrateTask(request) {
  const started = Date.now();
  const task_id = request?.task_id || crypto.randomUUID();

  try {
    const data = await route_task_to_agent(request?.agent_target, request);
    if (!validate_output_schema(data)) {
      throw new Error('La respuesta del subagente no cumple con el esquema esperado.');
    }
    return {
      task_id,
      status: 'success',
      execution_time_ms: Date.now() - started,
      data,
      error: null
    };
  } catch (err) {
    const fallback = handle_fallback_error({ message: err.message, transient: false });
    return {
      task_id,
      status: 'error',
      execution_time_ms: Date.now() - started,
      data: null,
      error: fallback.message
    };
  }
}
