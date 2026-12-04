/**
 * Agente Laura — Chat híbrido unificado para RoutApp (Parada + Sistema).
 * 1) Intención local determinista (hora, dólar, saludo, rutas, metro).
 * 2) Fallback a Ollama con prompt enriquecido de PI-INNOVA-Copia.
 * 3) Sanitización de respuestas IA sin regex complejas (S8786/S2871).
 * Funciones <= 30 líneas para cumplir con SonarQube.
 */
import { DESTINOS, TOTEM_ORIGEN, loadConsolidatedDestinations, findDestinationById } from './routing.js';
import { loadConsolidatedDataset, getUniqueStops, metros } from '../lib/consolidated-routes.js';
import { loadPlacesDirectory, queryPlaces } from './places.js';
import fs from 'node:fs';
import path from 'node:path';

export function normalizar(texto) {
  return String(texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

export function contieneAlguno(texto, ...palabras) {
  return palabras.some((p) => texto.includes(normalizar(p)));
}

export function buildDestinationAliases() {
  return [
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
}

export function destinosEnTexto(textoNorm, aliases) {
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

export function formatearDistancia(m) {
  if (m < 1000) return `${Math.round(m)} metros`;
  return `${(m / 1000).toFixed(1)} kilómetros`;
}

export function formatearTiempo(min) {
  const r = Math.max(1, Math.round(min));
  if (r < 60) return `${r} minutos`;
  const h = Math.floor(r / 60);
  const m = r % 60;
  return m ? `${h} hora y ${m} minutos` : `${h} hora`;
}

function stripTrailingSlashes(url) { let end = url.length; while (end > 0 && url.charCodeAt(end - 1) === 47) end -= 1; return url.slice(0, end); }

export function resolveOllamaServerConfig() {
  const cloudUrl = stripTrailingSlashes(String(process.env.OLLAMA_CLOUD_URL || '').trim());
  const apiKey = String(process.env.OLLAMA_API_KEY || '').trim();
  const cloudModel = String(process.env.OLLAMA_CLOUD_MODEL || '').trim();
  const localUrl = stripTrailingSlashes(String(process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').trim());
  const localModel = String(process.env.OLLAMA_MODEL || 'qwen2.5:0.5b').trim();
  if (cloudUrl && apiKey) {
    return { baseUrl: cloudUrl, model: cloudModel || localModel, apiKey, cloud: true };
  }
  return { baseUrl: localUrl, model: localModel, apiKey: '', cloud: false };
}

export function sanearRespuestaIA(texto) {
  let s = String(texto || '').trim();
  const tags = ['<think>', '</think>', '<thinking>', '</thinking>', '<reasoning>', '</reasoning>'];
  for (const t of tags) {
    let idx = s.indexOf(t);
    while (idx !== -1) {
      s = s.slice(0, idx) + s.slice(idx + t.length);
      idx = s.indexOf(t);
    }
  }
  return s.trim();
}

export function responderMetro(textoNorm, dataDir) {
  if (!contieneAlguno(textoNorm, 'metro', 'estaciones', 'linea 1', 'linea 2', 'linea 3')) return null;
  if (!dataDir) return 'El sistema de Metro de Caracas cuenta con varias líneas principales conectando la ciudad.';
  const metroFile = path.join(dataDir, 'maps', 'metro_wiki.json');
  if (!fs.existsSync(metroFile)) return 'El sistema de Metro de Caracas cuenta con varias líneas principales.';
  try {
    const raw = JSON.parse(fs.readFileSync(metroFile, 'utf8'));
    const lineas = Array.isArray(raw.lineas) ? raw.lineas : [];
    const lineasSnippet = lineas.slice(0, 7).map(l => `${l.nombre} (${l.estaciones ? l.estaciones.length : 0} estaciones)`).join(', ');
    const totalEst = lineas.reduce((acc, l) => acc + (Array.isArray(l.estaciones) ? l.estaciones.length : 0), 0);
    return `El Metro de Caracas tiene ${lineas.length} líneas principales y ${totalEst} estaciones en total. Líneas destacadas: ${lineasSnippet}.`;
  } catch {
    return 'El sistema de Metro de Caracas cuenta con múltiples líneas y estaciones en toda la ciudad.';
  }
}

const STOPWORDS_CATALOGO = new Set([
  'para', 'como', 'desde', 'hasta', 'quiero', 'llegar', 'llego', 'ruta', 'rutas', 'donde',
  'esta', 'cerca', 'hola', 'gracias', 'por', 'con', 'los', 'las', 'del', 'una', 'unos',
  'unas', 'que', 'hay', 'voy', 'mi', 'tu', 'al', 'el', 'la', 'de', 'en', 'viaje', 'viajar',
  'puedo', 'necesito', 'dime', 'sabes'
]);

function tokensCatalogo(textoNorm) {
  return [...new Set(textoNorm.split(/\s+/).filter((w) => w.length >= 4 && !STOPWORDS_CATALOGO.has(w)))];
}

function cargarLugaresDirectorio(dataDir, lugares) {
  if (Array.isArray(lugares) && lugares.length) return lugares;
  if (!dataDir) return [];
  return loadPlacesDirectory(path.join(dataDir, 'maps', 'lugares_directorio.json'));
}

export function responderTutorial(surface) {
  const base = 'Para usar RoutApp: escribe tu destino en el buscador y toca Planificar ruta. El mapa muestra paradas, recorrido y alternativas. Tambien puedes usar el microfono de Laura para pedir rutas, pagos o contratiempos con acciones de voz.';
  return surface === 'parada' ? `${base} Toca cualquier tarjeta para ampliar sus detalles.` : base;
}

export function responderPagos() {
  return 'Con RoutApp pagas asi: el QR dinamico MUNC2 cambia cada 30 segundos y funciona sin conexion; recarga tu billetera por Pago Movil C2B con monto personalizado; tambien puedes usar tu tarjeta NFC. Tarifas de Gaceta: General Bs. 230 en superficie y Bs. 160 en Metro; estudiante 50%; adulto mayor y CONAPDIS exonerados.';
}

export function responderTerminales() {
  return 'Terminales principales de Caracas: Nuevo Circo, La Bandera, Plaza Venezuela, Chacaíto, Petare, La California, El Silencio, Propatria y El Hatillo. Dime cual te interesa y te oriento con las rutas disponibles.';
}

export function responderContratiempos() {
  return 'En Contratiempos ves en tiempo real trancas, incidentes, eventos y clima. Puedes enviar reportes ciudadanos desde la app y usar el boton SOS para emergencias; Laura te comparte el estado y las alternativas de ruta.';
}

function buscarRutasCatalogo(textoNorm, dataDir) {
  const tokens = tokensCatalogo(textoNorm);
  if (!tokens.length) return [];
  const dataset = loadConsolidatedDataset(dataDir);
  const rutas = [];
  for (const r of dataset.routes || []) {
    if (!tokens.some((tok) => (r._searchHay || '').includes(tok))) continue;
    rutas.push(r);
    if (rutas.length >= 5) break;
  }
  return rutas;
}

function buscarLugaresDirectorio(textoNorm, lugares) {
  const tokens = tokensCatalogo(textoNorm);
  const vistos = new Set();
  const encontrados = [];
  for (const tok of tokens) {
    const res = queryPlaces(lugares, { q: tok, limit: 5 });
    for (const lugar of res.lugares || []) {
      const key = lugar.id || lugar.name;
      if (vistos.has(key)) continue;
      vistos.add(key);
      encontrados.push(lugar);
    }
  }
  return encontrados.slice(0, 5);
}

function responderCatalogo(textoNorm, dataDir, lugares) {
  const rutas = buscarRutasCatalogo(textoNorm, dataDir);
  const sitios = buscarLugaresDirectorio(textoNorm, lugares);
  if (!rutas.length && !sitios.length) return null;
  const partes = [];
  if (rutas.length) partes.push(`Rutas: ${rutas.map((r) => `${r.name || r.ruta_nombre} (${r.operadora || 'operadora'})`).join(', ')}`);
  if (sitios.length) partes.push(`Lugares: ${sitios.map((l) => `${l.name}${l.address ? ` - ${l.address}` : ''}`).join('; ')}`);
  return `Encontre estas coincidencias en el catalogo. ${partes.join('. ')}.`;
}

export function buildContextualFallback(texto, surface) {
  const t = normalizar(texto);
  if (contieneAlguno(t, 'qr', 'pagar', 'pago', 'pasaje', 'billetera', 'recarga', 'nfc', 'tarifa', 'saldo')) return responderPagos();
  if (contieneAlguno(t, 'contratiempo', 'tranca', 'trafico', 'incidente', 'evento', 'reporte', 'sos', 'emergencia', 'clima', 'lluvia')) return responderContratiempos();
  if (contieneAlguno(t, 'terminal', 'terminales')) return responderTerminales();
  if (contieneAlguno(t, 'tutorial', 'tour', 'guia', 'como funciona')) return responderTutorial(surface);
  return surface === 'parada'
    ? 'Puedo ayudarte ahora mismo con rutas locales en Caracas (Chacao, Plaza Venezuela, Sabana Grande, La Hoyada, Las Mercedes, UCV, Los Simbolos, El Valle y Coche), tasa del dolar oficial y lugares cercanos. A que destino quieres ir?'
    : 'Puedo ayudarte con rutas de Movi-Caracas, pago QR, aforo de unidades y planificacion de viajes. Que necesitas?';
}

export function getSystemPrompt(surface, dataDir, readDolar, texto) {
  let dolarInfo = 'No disponible';
  if (typeof readDolar === 'function') {
    try {
      const cache = readDolar();
      if (cache && Array.isArray(cache.dolares) && cache.dolares.length) {
        const oficial = cache.dolares.find((d) => d.fuente === 'oficial') || cache.dolares[0];
        dolarInfo = `${Number(oficial.promedio).toFixed(2)} Bs`;
      }
    } catch {}
  }
  const base = `Eres Laura, asistente de RoutApp en Caracas. Lugares conocidos: CCCT, Sambil, Centro San Ignacio, El Recreo, Centro Plaza, Parque Cristal. Tasa del dólar oficial actual: ${dolarInfo}. Responde breve (1 a 3 frases), cálida y precisa en español hablado (sin ~ ni abreviaturas). Soporte [A11Y:{clave:valor}].`;
  if (surface === 'parada') {
    return `${base} Estás en un tótem de Parada Inteligente: prioriza rutas a pie, paradas cercanas y accesibilidad.`;
  }
  return `${base} Estás en la app móvil Movi-Caracas: puedes dar info de rutas, QR, aforo y pagos.`;
}

export function findDestinationInText(textoNorm, aliases, dataDir) {
  const menciones = destinosEnTexto(textoNorm, aliases);
  const destinos = [];
  for (const m of menciones) {
    const dest = findDestinationById(m.id, dataDir);
    if (dest) destinos.push({ ...dest, aliasId: m.id, idx: m.idx });
  }
  destinos.sort((a, b) => a.idx - b.idx);
  return destinos;
}

export function intentarIntencionLocal(texto, { graph, readDolar, dataDir, surface = 'parada', lugares = [] }) {
  const t = normalizar(texto);
  if (!t) return null;
  const respuestas = [
    () => responderMetro(t, dataDir),
    () => responderFechaHora(t),
    () => responderDolar(t, readDolar),
    () => responderSocial(t, surface),
    () => responderRutaTexto(t, graph, dataDir, surface),
    () => responderIntencionesCatalogo(t, surface, dataDir, lugares)
  ];
  for (const respuesta of respuestas) {
    const r = respuesta();
    if (r) return r;
  }
  return null;
}

function responderFechaHora(t) {
  if (!contieneAlguno(t, 'que dia es', 'que fecha es', 'fecha de hoy', 'que hora es', 'hora actual')) return null;
  const now = new Date();
  const fecha = now.toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Caracas' });
  const hora = now.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Caracas' });
  return `Hoy es ${fecha} y son las ${hora} en Caracas.`;
}

function responderDolar(t, readDolar) {
  if (!contieneAlguno(t, 'dolar', 'tasa', 'bcv', 'cambio')) return null;
  const cache = typeof readDolar === 'function' ? readDolar() : null;
  if (!cache || !Array.isArray(cache.dolares) || !cache.dolares.length) return null;
  const oficial = cache.dolares.find((d) => d.fuente === 'oficial') || cache.dolares[0];
  const paralelo = cache.dolares.find((d) => d.fuente === 'paralelo');
  let resp = `Dólar oficial: ${Number(oficial.promedio).toFixed(2)} bolívares.`;
  if (paralelo) resp += ` Dólar paralelo: ${Number(paralelo.promedio).toFixed(2)} bolívares.`;
  return resp;
}

function responderSocial(t, surface) {
  const palabras = t.split(/\s+/).filter(Boolean);
  if (palabras.length <= 4 && contieneAlguno(t, 'hola', 'buenos dias', 'buenas tardes', 'buenas noches', 'hey', 'hi')) {
    return surface === 'parada'
      ? 'Hola. Soy Laura, tu asistente de RoutApp Parada. A que destino de Caracas te gustaria ir hoy?'
      : 'Hola. Soy Laura, tu asistente de Movi-Caracas. En que puedo ayudarte con tu viaje?';
  }
  if (contieneAlguno(t, 'quien eres', 'que puedes hacer', 'para que sirves', 'tus funciones')) {
    return surface === 'parada'
      ? 'Soy Laura, asistente de RoutApp Parada en Caracas. Puedo calcular rutas sobre el mapa local, darte la tasa del dolar y orientarte hacia lugares cercanos.'
      : 'Soy Laura, asistente de Movi-Caracas. Te ayudo con rutas, pago QR, aforo en tiempo real y planificacion de viajes.';
  }
  if (palabras.length <= 5 && contieneAlguno(t, 'gracias', 'muchas gracias')) return 'Con gusto, aqui estoy para ayudarte en tu viaje con RoutApp.';
  if (palabras.length <= 5 && contieneAlguno(t, 'adios', 'chao', 'hasta luego', 'nos vemos')) return 'Hasta luego, buen viaje con RoutApp.';
  return null;
}

function responderRutaTexto(t, graph, dataDir, surface) {
  const aliases = buildDestinationAliases();
  const menciones = findDestinationInText(t, aliases, dataDir);
  const modo = contieneAlguno(t, 'caminando', 'a pie', 'pie') ? 'walk' : contieneAlguno(t, 'carro', 'vehiculo', 'auto') ? 'drive' : 'bus';
  if (menciones.length >= 2 && menciones[0].aliasId !== menciones[1].aliasId) {
    const origen = menciones[0];
    const destino = menciones[1];
    const r = graph && typeof graph.rutasAlternativas === 'function' ? graph.rutasAlternativas(origen, destino, modo) : (graph ? graph.calcularRuta(origen, destino, modo) : null);
    if (r) {
      const vias = r.calles && r.calles.length ? ` pasando por ${r.calles.slice(0, 3).join(', ')}` : '';
      const modoTexto = modo === 'walk' ? 'a pie' : modo === 'drive' ? 'en carro' : 'en transporte';
      return `De ${origen.nombre} a ${destino.nombre} (${modoTexto}) son ${formatearDistancia(r.distancia_m)}, aproximadamente ${formatearTiempo(r.duracion_min)}${vias}.`;
    }
  }
  if (menciones.length === 1 && contieneAlguno(t, 'como llego', 'como llegar', 'ruta', 'llegar a', 'ir a', 'ir hacia', 'como voy', 'como ir', 'quiero ir')) {
    const destino = menciones[0];
    const origen = surface === 'parada' ? TOTEM_ORIGEN : (destino.id === 'plaza_venezuela' ? TOTEM_ORIGEN : DESTINOS.plaza_venezuela);
    const r = graph && typeof graph.rutasAlternativas === 'function' ? graph.rutasAlternativas(origen, destino, modo) : (graph ? graph.calcularRuta(origen, destino, modo) : null);
    if (r) {
      const vias = r.calles && r.calles.length ? ` tomando ${r.calles.slice(0, 3).join(', ')}` : '';
      const modoTexto = modo === 'walk' ? 'a pie' : modo === 'drive' ? 'en carro' : 'en bus';
      const desde = surface === 'parada' ? 'esta parada' : 'tu ubicacion';
      return `Para llegar a ${destino.nombre} desde ${desde} (${modoTexto}) son ${formatearDistancia(r.distancia_m)}, unos ${formatearTiempo(r.duracion_min)}${vias}.`;
    }
  }
  return responderParadasCercanas(t, dataDir);
}

function responderParadasCercanas(t, dataDir) {
  if (!contieneAlguno(t, 'parada cerca', 'paradas cerca', 'que paradas hay', 'paradas cercanas')) return null;
  const dataset = loadConsolidatedDataset(dataDir);
  const uniqueStops = getUniqueStops(dataset);
  const sample = uniqueStops.slice(0, 5).map(s => s.name).join(', ');
  return `Paradas cercanas en el catalogo: ${sample}. Consulta el mapa para ver todas las 2,619 paradas disponibles.`;
}

function responderIntencionesCatalogo(t, surface, dataDir, lugares) {
  if (contieneAlguno(t, 'tutorial', 'tour', 'guia', 'como funciona')) return responderTutorial(surface);
  if (contieneAlguno(t, 'qr', 'pagar', 'pago', 'pasaje', 'billetera', 'recarga', 'nfc', 'tarifa', 'saldo')) return responderPagos();
  if (contieneAlguno(t, 'terminal', 'terminales')) return responderTerminales();
  if (contieneAlguno(t, 'contratiempo', 'tranca', 'incidente', 'evento', 'reporte', 'sos', 'emergencia', 'clima', 'lluvia')) return responderContratiempos();
  const lugaresDir = cargarLugaresDirectorio(dataDir, lugares);
  return responderCatalogo(t, dataDir, lugaresDir);
}

export async function handleUnifiedChat(body, ctx) {
  const mensajes = Array.isArray(body?.mensajes) ? body.mensajes : (Array.isArray(body?.messages) ? body.messages : []);
  const lastUser = [...mensajes].reverse().find((m) => m && m.role === 'user' && m.content);
  const texto = lastUser ? String(lastUser.content).slice(0, 4000) : '';
  const surface = body?.surface === 'sistema' ? 'sistema' : 'parada';
  const dataDir = ctx?.dataDir;

  if (!texto.trim()) {
    return { status: 400, payload: { error: 'Se requiere al menos un mensaje de usuario en mensajes[].' } };
  }

  const local = intentarIntencionLocal(texto, { ...ctx, surface, dataDir });
  if (local) {
    return { status: 200, payload: { respuesta: sanearRespuestaIA(local), modelo: 'intent-local', origen: 'intencion-local', surface } };
  }

  const cfg = resolveOllamaServerConfig();
  const model = String(body?.modelo || cfg.model);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    const systemPrompt = getSystemPrompt(surface, dataDir, ctx?.readDolar, texto);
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
            respuesta: sanearRespuestaIA(content),
            modelo: model,
            origen: cfg.cloud ? 'ollama-cloud' : 'ollama-local',
            surface
          }
        };
      }
    }
  } catch {
    // Fallback acotado
  } finally {
    clearTimeout(timer);
  }

  const fallbackMsg = buildContextualFallback(texto, surface);

  return {
    status: 200,
    payload: {
      respuesta: sanearRespuestaIA(fallbackMsg),
      modelo: 'fallback-local',
      origen: 'intencion-local',
      surface
    }
  };
}

export async function handleParadaChat(body, ctx) {
  return handleUnifiedChat({ ...body, surface: 'parada' }, ctx);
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
    // Ignorar error de salud
  } finally {
    clearTimeout(timer);
  }
  return { disponible: false, modo: 'inactivo', modelo: cfg.model, modelos: [] };
}
