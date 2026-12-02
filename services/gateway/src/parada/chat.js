/**
 * Agente Laura — Chat híbrido en backend para RoutApp Parada.
 * 1) Intención local determinista (hora, dólar, saludo, rutas OSM reales).
 * 2) Fallback a Ollama (Cloud si OLLAMA_CLOUD_URL + OLLAMA_API_KEY están en env del servidor; si no local).
 * Nunca expone claves al frontend.
 */
import { DESTINOS, TOTEM_ORIGEN } from './routing.js';

function normalizar(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function contieneAlguno(texto, ...palabras) {
  return palabras.some((p) => texto.includes(normalizar(p)));
}

function destinosEnTexto(textoNorm) {
  const aliases = [
    ['plaza_venezuela', ['plaza venezuela', 'plaza vzla']],
    ['sabana_grande', ['sabana grande']],
    ['la_hoyada', ['la hoyada', 'hoyada']],
    ['las_mercedes', ['las mercedes', 'mercedes']],
    ['los_simbolos', ['los simbolos', 'simbolos']],
    ['el_valle', ['el valle']],
    ['chacao', ['chacao']],
    ['coche', ['coche']],
    ['ucv', ['ucv', 'ciudad universitaria']]
  ];
  const encontrados = [];
  for (const [id, keys] of aliases) {
    for (const k of keys) {
      const idx = textoNorm.indexOf(k);
      if (idx !== -1) {
        encontrados.push({ id, idx });
        break;
      }
    }
  }
  encontrados.sort((a, b) => a.idx - b.idx);
  return encontrados;
}

function formatearDistancia(m) {
  if (m < 1000) return `${Math.round(m)} metros`;
  return `${(m / 1000).toFixed(1)} kilómetros`;
}

function formatearTiempo(min) {
  const r = Math.max(1, Math.round(min));
  if (r < 60) return `${r} minutos`;
  const h = Math.floor(r / 60);
  const m = r % 60;
  return m ? `${h} hora y ${m} minutos` : `${h} hora`;
}

export function resolveOllamaServerConfig() {
  const cloudUrl = String(process.env.OLLAMA_CLOUD_URL || '').trim().replace(/\/+$/, '');
  const apiKey = String(process.env.OLLAMA_API_KEY || '').trim();
  const cloudModel = String(process.env.OLLAMA_CLOUD_MODEL || '').trim();
  const localUrl = String(process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434')
    .trim()
    .replace(/\/+$/, '');
  const localModel = String(process.env.OLLAMA_MODEL || 'qwen2.5:0.5b').trim();

  if (cloudUrl && apiKey) {
    return { baseUrl: cloudUrl, model: cloudModel || localModel, apiKey, cloud: true };
  }
  return { baseUrl: localUrl, model: localModel, apiKey: '', cloud: false };
}

export function intentarIntencionLocal(texto, { graph, readDolar }) {
  const t = normalizar(texto);
  if (!t) return null;

  // Fecha y hora
  if (contieneAlguno(t, 'que dia es', 'que fecha es', 'fecha de hoy', 'que hora es', 'hora actual')) {
    const now = new Date();
    const fecha = now.toLocaleDateString('es-VE', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'America/Caracas'
    });
    const hora = now.toLocaleTimeString('es-VE', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'America/Caracas'
    });
    return `Hoy es ${fecha} y son las ${hora} en Caracas.`;
  }

  // Dólar / tasa
  if (contieneAlguno(t, 'dolar', 'tasa', 'bcv', 'cambio')) {
    const cache = readDolar();
    if (cache && Array.isArray(cache.dolares) && cache.dolares.length) {
      const oficial = cache.dolares.find((d) => d.fuente === 'oficial') || cache.dolares[0];
      const paralelo = cache.dolares.find((d) => d.fuente === 'paralelo');
      let resp = `Dólar oficial: ${Number(oficial.promedio).toFixed(2)} Bs.`;
      if (paralelo) resp += ` Dólar paralelo: ${Number(paralelo.promedio).toFixed(2)} Bs.`;
      return resp;
    }
  }

  // Saludo corto
  const palabras = t.split(/\s+/).filter(Boolean);
  if (palabras.length <= 4 && contieneAlguno(t, 'hola', 'buenos dias', 'buenas tardes', 'buenas noches', 'hey', 'hi')) {
    return '¡Hola! Soy Laura, tu asistente de RoutApp Parada. ¿A qué destino de Caracas te gustaría ir hoy?';
  }

  // Quién eres
  if (contieneAlguno(t, 'quien eres', 'que puedes hacer', 'para que sirves', 'tus funciones')) {
    return 'Soy Laura, la asistente de RoutApp Parada en Caracas. Puedo calcular rutas sobre el mapa local, darte la tasa del dólar y orientarte hacia lugares cercanos.';
  }

  // Gracias / despedida
  if (palabras.length <= 5 && contieneAlguno(t, 'gracias', 'muchas gracias')) {
    return 'Con gusto, aquí estoy para ayudarte en tu viaje con RoutApp.';
  }
  if (palabras.length <= 5 && contieneAlguno(t, 'adios', 'chao', 'hasta luego', 'nos vemos')) {
    return 'Hasta luego, buen viaje con RoutApp.';
  }

  // Rutas entre destinos
  const menciones = destinosEnTexto(t);
  const modo = contieneAlguno(t, 'caminando', 'a pie', 'pie')
    ? 'walk'
    : contieneAlguno(t, 'carro', 'vehiculo', 'auto')
      ? 'drive'
      : 'bus';

  if (menciones.length >= 2 && menciones[0].id !== menciones[1].id) {
    const origen = DESTINOS[menciones[0].id];
    const destino = DESTINOS[menciones[1].id];
    const r = graph ? graph.calcularRuta(origen, destino, modo) : null;
    if (r) {
      const vias = r.calles.length ? ` pasando por ${r.calles.slice(0, 3).join(', ')}` : '';
      return `De ${origen.nombre} a ${destino.nombre} (${modo === 'walk' ? 'a pie' : modo === 'drive' ? 'en carro' : 'en transporte'}) son ${formatearDistancia(r.distancia_m)}, aproximadamente ${formatearTiempo(r.duracion_min)}${vias}.`;
    }
  }

  if (
    menciones.length === 1 &&
    contieneAlguno(t, 'como llego', 'como llegar', 'ruta', 'llegar a', 'ir a', 'ir hacia', 'como voy', 'como ir', 'quiero ir')
  ) {
    const destino = DESTINOS[menciones[0].id];
    const r = graph ? graph.calcularRuta(TOTEM_ORIGEN, destino, modo) : null;
    if (r) {
      const vias = r.calles.length ? ` tomando ${r.calles.slice(0, 3).join(', ')}` : '';
      return `Para llegar a ${destino.nombre} desde esta parada (${modo === 'walk' ? 'a pie' : modo === 'drive' ? 'en carro' : 'en bus'}) son ${formatearDistancia(r.distancia_m)}, unos ${formatearTiempo(r.duracion_min)}${vias}.`;
    }
  }

  return null;
}

export async function handleParadaChat(body, ctx) {
  const mensajes = Array.isArray(body?.mensajes)
    ? body.mensajes
    : Array.isArray(body?.messages)
      ? body.messages
      : [];
  const lastUser = [...mensajes].reverse().find((m) => m && m.role === 'user' && m.content);
  const texto = lastUser ? String(lastUser.content).slice(0, 4000) : '';

  if (!texto.trim()) {
    return {
      status: 400,
      payload: { error: 'Se requiere al menos un mensaje de usuario en mensajes[].' }
    };
  }

  // 1) Intención local primero
  const local = intentarIntencionLocal(texto, ctx);
  if (local) {
    return {
      status: 200,
      payload: {
        respuesta: local,
        modelo: 'intent-local',
        origen: 'intencion-local'
      }
    };
  }

  // 2) Ollama desde backend
  const cfg = resolveOllamaServerConfig();
  const model = String(body?.modelo || cfg.model);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    const systemPrompt =
      'Eres Laura, asistente de RoutApp Parada en Caracas. Responde breve (1 a 3 frases), cálida y precisa en español. No inventes líneas ni tarifas.';
    const trimmed = mensajes.slice(-10).map((m) => ({
      role: m.role === 'assistant' || m.role === 'system' ? m.role : 'user',
      content: String(m.content || '').slice(0, 4000)
    }));
    if (!trimmed.some((m) => m.role === 'system')) {
      trimmed.unshift({ role: 'system', content: systemPrompt });
    }
    const res = await fetch(`${cfg.baseUrl}/api/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, messages: trimmed, stream: false }),
      signal: controller.signal
    });
    if (res.ok) {
      const data = await res.json();
      const content = data?.message?.content || data?.response || '';
      if (content) {
        return {
          status: 200,
          payload: {
            respuesta: String(content).trim(),
            modelo: model,
            origen: cfg.cloud ? 'ollama-cloud' : 'ollama-local'
          }
        };
      }
    }
  } catch {
    // Fallback acotado si Ollama no está encendido
  } finally {
    clearTimeout(timer);
  }

  return {
    status: 200,
    payload: {
      respuesta:
        'Puedo ayudarte ahora mismo con rutas locales en Caracas (Chacao, Plaza Venezuela, Sabana Grande, La Hoyada, Las Mercedes, UCV, Los Símbolos, El Valle y Coche), tasa del dólar oficial y lugares cercanos. ¿A qué destino quieres ir?',
      modelo: 'fallback-local',
      origen: 'intencion-local'
    }
  };
}

export async function checkOllamaHealth() {
  const cfg = resolveOllamaServerConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const headers = cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {};
    const res = await fetch(`${cfg.baseUrl}/api/tags`, { headers, signal: controller.signal });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        disponible: true,
        modo: cfg.cloud ? 'ollama-cloud' : 'ollama-local',
        modelo: cfg.model,
        modelos: Array.isArray(data.models) ? data.models.map((m) => m.name) : []
      };
    }
  } catch {
    // offline
  } finally {
    clearTimeout(timer);
  }
  return {
    disponible: false,
    modo: 'intencion-local',
    modelo: cfg.model,
    modelos: []
  };
}
