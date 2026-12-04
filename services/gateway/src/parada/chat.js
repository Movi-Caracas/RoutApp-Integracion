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
  'puedo', 'necesito', 'dime', 'sabes', 'where', 'is', 'my', 'bus', 'schedule', 'route',
  'onde', 'vem', 'onibus', 'horario', 'rotas', 'para'
]);

function tokensCatalogo(textoNorm) {
  return [...new Set(textoNorm.split(/\s+/).filter((w) => w.length >= 4 && !STOPWORDS_CATALOGO.has(w)))];
}

function cargarLugaresDirectorio(dataDir, lugares) {
  if (Array.isArray(lugares) && lugares.length) return lugares;
  if (!dataDir) return [];
  return loadPlacesDirectory(path.join(dataDir, 'maps', 'lugares_directorio.json'));
}

export function detectReplyLang(textoNorm, mensajes) {
  const words = new Set(String(textoNorm || '').split(/[^a-z0-9]+/).filter(Boolean));
  const hasWord = (...list) => list.some((w) => words.has(w));
  if (hasWord('where', 'schedule', 'hello', 'how', 'ticket', 'fare', 'station', 'travel', 'thanks', 'goodbye')) return 'en';
  if (hasWord('onde', 'onibus', 'passagem', 'estacao', 'viagem', 'obrigado', 'rotas')) return 'pt';
  for (const m of (Array.isArray(mensajes) ? mensajes : [])) {
    if (m && m.role === 'system') {
      const st = String(m.content || '').toLowerCase();
      if (st.includes('english') || st.includes('idioma: en') || st.includes('language: en')) return 'en';
      if (st.includes('portugues') || st.includes('idioma: pt') || st.includes('portuguese')) return 'pt';
    }
  }
  return 'es';
}

export function responderTutorial(surface, lang = 'es') {
  if (lang === 'en') {
    const base = 'To use RoutApp: type your destination in the search bar and tap Route Planner. The map shows stops, route, and alternatives. You can also use Laura’s microphone for voice commands.';
    return surface === 'parada' ? `${base} Tap any card to view details.` : base;
  }
  if (lang === 'pt') {
    const base = 'Para usar o RoutApp: digite seu destino na barra de busca e toque em Planejar rota. O mapa mostra paradas, rota e alternativas. Voce tambem pode usar o microfone da Laura.';
    return surface === 'parada' ? `${base} Toque em qualquer cartao para ampliar os detalhes.` : base;
  }
  const base = 'Para usar RoutApp: escribe tu destino en el buscador y toca Planificar ruta. El mapa muestra paradas, recorrido y alternativas. Tambien puedes usar el microfono de Laura para pedir rutas, pagos o contratiempos con acciones de voz.';
  return surface === 'parada' ? `${base} Toca cualquier tarjeta para ampliar sus detalles.` : base;
}

export function responderPagos(lang = 'es') {
  if (lang === 'en') {
    return 'How to pay in RoutApp: dynamic QR MUNC2 refreshes every 30s and works offline; top up wallet via mobile payment C2B with custom amounts; NFC cards supported. Official fares: Surface Bs. 230, Metro Bs. 160; students 50% off; seniors and CONAPDIS free.';
  }
  if (lang === 'pt') {
    return 'Como pagar no RoutApp: QR dinamico MUNC2 atualiza a cada 30s e funciona offline; recarregue sua carteira via pagamento movel C2B; suporte a cartao NFC. Tarifas oficiais: Superficie Bs. 230, Metro Bs. 160; estudantes 50%; idosos e CONAPDIS isentos.';
  }
  return 'Con RoutApp pagas asi: el QR dinamico MUNC2 cambia cada 30 segundos y funciona sin conexion; recarga tu billetera por Pago Movil C2B con monto personalizado; tambien puedes usar tu tarjeta NFC. Tarifas de Gaceta: General Bs. 230 en superficie y Bs. 160 en Metro; estudiante 50%; adulto mayor y CONAPDIS exonerados.';
}

export function responderTerminales(lang = 'es') {
  if (lang === 'en') {
    return 'Main Caracas terminals: Nuevo Circo, La Bandera, Plaza Venezuela, Chacaíto, Petare, La California, El Silencio, Propatria, El Hatillo. Tell me which one interests you and I will guide you with available routes.';
  }
  if (lang === 'pt') {
    return 'Principais terminais de Caracas: Nuevo Circo, La Bandera, Plaza Venezuela, Chacaíto, Petare, La California, El Silencio, Propatria, El Hatillo. Diga qual lhe interessa para orientar sobre rotas.';
  }
  return 'Terminales principales de Caracas: Nuevo Circo, La Bandera, Plaza Venezuela, Chacaíto, Petare, La California, El Silencio, Propatria y El Hatillo. Dime cual te interesa y te oriento con las rutas disponibles.';
}

export function responderContratiempos(lang = 'es') {
  if (lang === 'en') {
    return 'In Incidents you see live traffic, events, and weather. You can send citizen reports and use the SOS button for emergencies; Laura shares status and route alternatives.';
  }
  if (lang === 'pt') {
    return 'Em Contratempos voce ve transito em tempo real, incidentes e clima. Voce pode enviar relatorios cidadaos e usar o botao SOS; Laura compartilha o status e rotas alternativas.';
  }
  return 'En Contratiempos ves en tiempo real trancas, incidentes, eventos y clima. Puedes enviar reportes ciudadanos desde la app y usar el boton SOS para emergencias; Laura te comparte el estado y las alternativas de ruta.';
}

export function responderBusEnVivo(systemText, lang = 'es') {
  const st = String(systemText || '');
  const hasGps = st.includes('Unidades GPS en vivo:');
  let count = 0;
  if (hasGps) {
    const match = st.match(/Unidades GPS en vivo:\s*(\d+)/i);
    if (match) count = parseInt(match[1], 10) || 0;
  }
  if (lang === 'en') {
    if (hasGps && count > 0) return `Live GPS units available: ${count}. Check the live map under Routes -> Live GPS / Your Stop to view exact positions and capacity.`;
    return 'Live BLE GPS tracking and vehicle capacity are available under Routes (live map) or Home -> Your Stop.';
  }
  if (lang === 'pt') {
    if (hasGps && count > 0) return `Unidades GPS ao vivo disponiveis: ${count}. Consulte o mapa em Rotas -> GPS ao vivo / Sua Parada para ver posicoes e lotacao.`;
    return 'O rastreamento GPS BLE em tempo real e a lotacao dos veiculos podem ser consultados em Rotas (mapa ao vivo) ou Inicio -> Sua Parada.';
  }
  if (hasGps && count > 0) return `Unidades GPS en vivo activas: ${count}. Consulta el mapa en Rutas -> GPS en vivo / Tu Parada para ver ubicacion exacta y aforo en tiempo real.`;
  return 'Las unidades con GPS BLE en tiempo real y su aforo se pueden consultar en Rutas (mapa en vivo) o Inicio -> Tu Parada.';
}

export function responderHorarios(lang = 'es') {
  if (lang === 'en') {
    return 'Schedule: Caracas Metro operates daily from 05:30 to 23:00 (peak frequency 4-6 min, off-peak 8-12 min). Surface and feeder routes typically run from 05:30 to 21:30-22:30. Check Routes -> Metro or Lines for details.';
  }
  if (lang === 'pt') {
    return 'Horarios: O Metro de Caracas opera diariamente das 05:30 as 23:00 (pico 4-6 min, vale 8-12 min). Rotas de superficie e alimentadoras tipicamente das 05:30 as 21:30-22:30. Consulte Rotas -> Metro ou Linhas.';
  }
  return 'Horarios: El Metro de Caracas opera de 05:30 a 23:00 (frecuencia en hora pico 4-6 min, valle 8-12 min). Las rutas superficiales y alimentadoras operan tipicamente de 05:30 a 21:30-22:30. Consulta Rutas -> Metro o Lineas.';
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

function responderCatalogo(textoNorm, dataDir, lugares, lang = 'es') {
  const rutas = buscarRutasCatalogo(textoNorm, dataDir);
  const sitios = buscarLugaresDirectorio(textoNorm, lugares);
  if (!rutas.length && !sitios.length) return null;
  const partes = [];
  if (rutas.length) partes.push(`Rutas: ${rutas.map((r) => `${r.name || r.ruta_nombre} (${r.operadora || 'operadora'})`).join(', ')}`);
  if (sitios.length) partes.push(`Lugares: ${sitios.map((l) => `${l.name}${l.address ? ` - ${l.address}` : ''}`).join('; ')}`);
  if (lang === 'en') return `Found these matches in catalog. ${partes.join('. ')}.`;
  if (lang === 'pt') return `Encontrei estas correspondencias no catalogo. ${partes.join('. ')}.`;
  return `Encontre estas coincidencias en el catalogo. ${partes.join('. ')}.`;
}

export function buildContextualFallback(texto, surface, lang = 'es', systemText = '') {
  const t = normalizar(texto);
  if (contieneAlguno(t, 'qr', 'pagar', 'pago', 'pasaje', 'billetera', 'recarga', 'nfc', 'tarifa', 'saldo', 'ticket', 'fare')) return responderPagos(lang);
  if (contieneAlguno(t, 'contratiempo', 'tranca', 'trafico', 'incidente', 'evento', 'reporte', 'sos', 'emergencia', 'clima', 'lluvia', 'incident', 'traffic')) return responderContratiempos(lang);
  if (contieneAlguno(t, 'terminal', 'terminales')) return responderTerminales(lang);
  if (contieneAlguno(t, 'tutorial', 'tour', 'guia', 'como funciona', 'guide', 'how does it work')) return responderTutorial(surface, lang);
  if (contieneAlguno(t, 'donde viene', 'donde esta el bus', 'donde esta mi bus', 'donde esta el autobus', 'gps en vivo', 'aforo', 'where is my bus', 'bus location', 'onde vem')) return responderBusEnVivo(systemText, lang);
  if (contieneAlguno(t, 'horario', 'horarios', 'schedule', 'primer tren', 'ultimo tren')) return responderHorarios(lang);
  if (lang === 'en') {
    return surface === 'parada'
      ? 'I can help you right now with local routes in Caracas (Chacao, Plaza Venezuela, Sabana Grande, La Hoyada, Las Mercedes, UCV, Los Simbolos, El Valle and Coche), official dollar rate and nearby places. What is your destination?'
      : 'I can help you with RoutApp routes, QR payment, capacity and trip planning. What do you need?';
  }
  if (lang === 'pt') {
    return surface === 'parada'
      ? 'Posso te ajudar agora com rotas locais em Caracas (Chacao, Plaza Venezuela, Sabana Grande, La Hoyada, Las Mercedes, UCV, Los Simbolos, El Valle e Coche), cotacao do dolar e lugares proximos. Qual o seu destino?'
      : 'Posso te ajudar com rotas do RoutApp, pagamento QR, lotacao e planejamento de viagens. O que voce precisa?';
  }
  return surface === 'parada'
    ? 'Puedo ayudarte ahora mismo con rutas locales en Caracas (Chacao, Plaza Venezuela, Sabana Grande, La Hoyada, Las Mercedes, UCV, Los Simbolos, El Valle y Coche), tasa del dolar oficial y lugares cercanos. A que destino quieres ir?'
    : 'Puedo ayudarte con rutas de RoutApp, pago QR, aforo de unidades y planificacion de viajes. Que necesitas?';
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
  return `${base} Estás en la app móvil RoutApp: puedes dar info de rutas, QR, aforo y pagos.`;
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

export function intentarIntencionLocal(texto, { graph, readDolar, dataDir, surface = 'parada', lugares = [], systemText = '', mensajes = [] }) {
  const t = normalizar(texto);
  if (!t) return null;
  const lang = detectReplyLang(t, mensajes);
  const respuestas = [
    () => responderMetro(t, dataDir),
    () => responderFechaHora(t),
    () => responderDolar(t, readDolar),
    () => responderSocial(t, surface, lang),
    () => responderBusEnVivoIntent(t, systemText, lang),
    () => responderHorariosIntent(t, lang),
    () => responderRutaTexto(t, graph, dataDir, surface),
    () => responderIntencionesCatalogo(t, surface, dataDir, lugares, lang)
  ];
  for (const respuesta of respuestas) {
    const r = respuesta();
    if (r) return r;
  }
  return null;
}

function responderBusEnVivoIntent(t, systemText, lang) {
  if (!contieneAlguno(t, 'donde viene', 'donde esta el bus', 'donde esta mi bus', 'donde esta el autobus', 'donde esta la unidad', 'gps en vivo', 'unidades en vivo', 'ubicacion del bus', 'aforo', 'where is my bus', 'where is the bus', 'bus location', 'live gps', 'onde vem', 'onde esta o onibus')) return null;
  return responderBusEnVivo(systemText, lang);
}

function responderHorariosIntent(t, lang) {
  if (!contieneAlguno(t, 'horario', 'horarios', 'schedule', 'a que hora abre', 'a que hora cierra', 'primer tren', 'ultimo tren', 'frecuencia', 'opening hours')) return null;
  return responderHorarios(lang);
}

function responderFechaHora(t) {
  if (!contieneAlguno(t, 'que dia es', 'que fecha es', 'fecha de hoy', 'que hora es', 'hora actual')) return null;
  const now = new Date();
  const fecha = now.toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Caracas' });
  const hora = now.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Caracas' });
  return `Hoy es ${fecha} y son las ${hora} en Caracas.`;
}

function responderDolar(t, readDolar) {
  if (!contieneAlguno(t, 'dolar', 'tasa', 'bcv', 'cambio', 'dollar', 'exchange rate')) return null;
  const cache = typeof readDolar === 'function' ? readDolar() : null;
  if (!cache || !Array.isArray(cache.dolares) || !cache.dolares.length) return null;
  const oficial = cache.dolares.find((d) => d.fuente === 'oficial') || cache.dolares[0];
  const paralelo = cache.dolares.find((d) => d.fuente === 'paralelo');
  let resp = `Dólar oficial: ${Number(oficial.promedio).toFixed(2)} bolívares.`;
  if (paralelo) resp += ` Dólar paralelo: ${Number(paralelo.promedio).toFixed(2)} bolívares.`;
  return resp;
}

function responderSocial(t, surface, lang = 'es') {
  const palabras = t.split(/\s+/).filter(Boolean);
  if (palabras.length <= 4 && contieneAlguno(t, 'hola', 'buenos dias', 'buenas tardes', 'buenas noches', 'hey', 'hi', 'hello', 'ola')) {
    if (lang === 'en') return surface === 'parada' ? 'Hello. I am Laura, your RoutApp Stop assistant. What Caracas destination would you like to visit today?' : 'Hello. I am Laura, your RoutApp assistant. How can I help with your trip?';
    if (lang === 'pt') return surface === 'parada' ? 'Ola. Sou a Laura, sua assistente do RoutApp Parada. Para qual destino em Caracas gostaria de ir hoje?' : 'Ola. Sou a Laura, sua assistente do RoutApp. Como posso ajudar na sua viagem?';
    return surface === 'parada'
      ? 'Hola. Soy Laura, tu asistente de RoutApp Parada. A que destino de Caracas te gustaria ir hoy?'
      : 'Hola. Soy Laura, tu asistente de RoutApp. En que puedo ayudarte con tu viaje?';
  }
  if (contieneAlguno(t, 'quien eres', 'que puedes hacer', 'para que sirves', 'tus funciones', 'who are you', 'what can you do', 'quem e voce')) {
    if (lang === 'en') return surface === 'parada' ? 'I am Laura, RoutApp Stop assistant in Caracas. I can calculate local routes on the map, provide the dollar rate, and guide you to nearby places.' : 'I am Laura, RoutApp assistant. I help you with routes, QR payment, live capacity and trip planning.';
    if (lang === 'pt') return surface === 'parada' ? 'Sou a Laura, assistente do RoutApp Parada em Caracas. Posso calcular rotas no mapa, informar a cotacao do dolar e lugares proximos.' : 'Sou a assistente Laura do RoutApp. Ajudo com rotas, pagamento QR, lotacao em tempo real e planejamento.';
    return surface === 'parada'
      ? 'Soy Laura, asistente de RoutApp Parada en Caracas. Puedo calcular rutas sobre el mapa local, darte la tasa del dolar y orientarte hacia lugares cercanos.'
      : 'Soy Laura, asistente de RoutApp. Te ayudo con rutas, pago QR, aforo en tiempo real y planificacion de viajes.';
  }
  if (palabras.length <= 5 && contieneAlguno(t, 'gracias', 'muchas gracias', 'thank you', 'thanks', 'obrigado')) {
    if (lang === 'en') return 'You are welcome, I am here to help with your RoutApp trip.';
    if (lang === 'pt') return 'De nada, estou aqui para ajudar na sua viagem com o RoutApp.';
    return 'Con gusto, aqui estoy para ayudarte en tu viaje con RoutApp.';
  }
  if (palabras.length <= 5 && contieneAlguno(t, 'adios', 'chao', 'hasta luego', 'nos vemos', 'bye', 'goodbye', 'tchau')) {
    if (lang === 'en') return 'Goodbye, have a great trip with RoutApp.';
    if (lang === 'pt') return 'Ate logo, boa viagem com o RoutApp.';
    return 'Hasta luego, buen viaje con RoutApp.';
  }
  return null;
}

function responderRutaTexto(t, graph, dataDir, surface) {
  const aliases = buildDestinationAliases();
  const menciones = findDestinationInText(t, aliases, dataDir);
  const modo = contieneAlguno(t, 'caminando', 'a pie', 'pie', 'walk') ? 'walk' : contieneAlguno(t, 'carro', 'vehiculo', 'auto', 'drive') ? 'drive' : 'bus';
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
  if (menciones.length === 1 && contieneAlguno(t, 'como llego', 'como llegar', 'ruta', 'llegar a', 'ir a', 'ir hacia', 'como voy', 'como ir', 'quiero ir', 'how to get', 'route')) {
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
  if (!contieneAlguno(t, 'parada cerca', 'paradas cerca', 'que paradas hay', 'paradas cercanas', 'nearby stops', 'paradas proximas')) return null;
  const dataset = loadConsolidatedDataset(dataDir);
  const uniqueStops = getUniqueStops(dataset);
  const sample = uniqueStops.slice(0, 5).map(s => s.name).join(', ');
  return `Paradas cercanas en el catalogo: ${sample}. Consulta el mapa para ver todas las 2,619 paradas disponibles.`;
}

function responderIntencionesCatalogo(t, surface, dataDir, lugares, lang = 'es') {
  if (contieneAlguno(t, 'tutorial', 'tour', 'guia', 'como funciona', 'guide', 'how does it work')) return responderTutorial(surface, lang);
  if (contieneAlguno(t, 'qr', 'pagar', 'pago', 'pasaje', 'billetera', 'recarga', 'nfc', 'tarifa', 'saldo', 'pay', 'ticket', 'fare')) return responderPagos(lang);
  if (contieneAlguno(t, 'terminal', 'terminales')) return responderTerminales(lang);
  if (contieneAlguno(t, 'contratiempo', 'tranca', 'incidente', 'evento', 'reporte', 'sos', 'emergencia', 'clima', 'lluvia', 'incident', 'traffic')) return responderContratiempos(lang);
  const lugaresDir = cargarLugaresDirectorio(dataDir, lugares);
  return responderCatalogo(t, dataDir, lugaresDir, lang);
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

  const systemMsg = mensajes.find((m) => m && m.role === 'system');
  const systemText = systemMsg ? String(systemMsg.content || '') : '';

  const local = intentarIntencionLocal(texto, { ...ctx, surface, dataDir, systemText, mensajes });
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

  const replyLang = detectReplyLang(normalizar(texto), mensajes);
  const fallbackMsg = buildContextualFallback(texto, surface, replyLang, systemText);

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
