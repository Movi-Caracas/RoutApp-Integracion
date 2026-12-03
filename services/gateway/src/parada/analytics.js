/**
 * Analítica local en JSONL + enriquecimiento dual opcional con Supabase para RoutApp Parada.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DESTINOS } from './routing.js';
import { isSupabaseConfigured } from '../lib/auth.js';
import { supabaseRequest } from '../lib/supabase.js';

const CARACAS_TZ = 'America/Caracas';
const CARACAS_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: CARACAS_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false
});

function caracasParts(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = Object.fromEntries(CARACAS_FMT.formatToParts(d).map((p) => [p.type, p.value]));
  const hourStr = parts.hour === '24' ? '00' : parts.hour;
  const dia = `${parts.year}-${parts.month}-${parts.day}`;
  return {
    dia,
    hora: Number(hourStr) || 0,
    hhmm: `${hourStr}:${parts.minute}`,
    full: `${dia} ${hourStr}:${parts.minute}:${parts.second}`,
    short: `${dia} ${hourStr}:${parts.minute}`
  };
}

function safeText(val, maxLen) {
  return String(val || '').trim().slice(0, maxLen);
}

function clampMs(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(600000, Math.round(n));
}

function normalizeEvent(raw, fallbackSource = '') {
  if (!raw || typeof raw !== 'object') return null;
  const t = new Date(raw.t || raw.ts || raw.created_at || Date.now());
  if (Number.isNaN(t.getTime())) return null;
  const meta = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
  const parts = caracasParts(t);
  const ms = clampMs(raw.ms ?? meta.ms ?? 0);
  const valor = Number(raw.valor ?? meta.valor ?? 0);
  return {
    tMs: t.getTime(),
    tIso: t.toISOString(),
    tipo: safeText(raw.tipo || raw.type || 'evento', 64).toLowerCase(),
    usuario: safeText(raw.usuario || meta.usuario || 'anonimo', 80) || 'anonimo',
    destino: safeText(raw.destino || meta.destino, 64),
    anuncio: safeText(raw.anuncio || meta.anuncio, 64),
    categoria: safeText(raw.categoria || meta.categoria, 32),
    modo: safeText(raw.modo || meta.modo, 16),
    ms,
    intencion: safeText(raw.intencion || meta.intencion, 32),
    etiqueta: safeText(raw.etiqueta || raw.label || meta.etiqueta, 120),
    seccion: safeText(raw.seccion || meta.seccion, 64),
    valor: Number.isFinite(valor) ? valor : 0,
    hora: Number.isInteger(raw.hora) && raw.hora >= 0 && raw.hora < 24 ? raw.hora : parts.hora,
    dia: /^\d{4}-\d{2}-\d{2}$/.test(raw.dia || '') ? raw.dia : parts.dia,
    fuente: safeText(raw.fuente || fallbackSource, 32)
  };
}

function readJsonlEvents(filePath, fallbackSource = '') {
  if (!filePath || !fs.existsSync(filePath)) return [];
  try {
    const lines = fs.readFileSync(filePath, 'utf8').split('\n').filter(Boolean);
    const out = [];
    for (const line of lines) {
      try {
        const ev = normalizeEvent(JSON.parse(line), fallbackSource);
        if (ev) out.push(ev);
      } catch {
        // ignorar línea JSONL corrupta
      }
    }
    return out;
  } catch {
    return [];
  }
}

function readAdsCatalog(adsFile) {
  const map = new Map();
  if (!adsFile || !fs.existsSync(adsFile)) return map;
  try {
    const list = JSON.parse(fs.readFileSync(adsFile, 'utf8'));
    if (!Array.isArray(list)) return map;
    for (const ad of list) {
      if (!ad?.id) continue;
      const title = typeof ad.title === 'object' ? ad.title.es || ad.title.en || ad.id : ad.title;
      map.set(ad.id, { titulo: String(title || ad.id), categoria: String(ad.kind || '') });
    }
  } catch {
    // catálogo local opcional
  }
  return map;
}

function mapSupabaseAnalyticsRows(sessions, impressions, touches, catalogRows, catalogMap) {
  for (const ad of catalogRows || []) {
    if (ad?.id) catalogMap.set(ad.id, { titulo: ad.title || ad.id, categoria: ad.category || '' });
  }
  const events = [];
  for (const s of sessions || []) {
    const ev = normalizeEvent({ t: s.started_at, tipo: 'sesion', usuario: s.session_token, fuente: 'supabase' });
    if (ev) events.push(ev);
  }
  for (const imp of impressions || []) {
    const ev = normalizeEvent({ t: imp.shown_at, tipo: 'anuncio_impresion', anuncio: imp.ad_id, destino: imp.location, usuario: imp.session_token, fuente: 'supabase' });
    if (ev) events.push(ev);
  }
  for (const tch of touches || []) {
    const ev = normalizeEvent({ t: tch.touched_at, tipo: 'anuncio_click', anuncio: tch.ad_id, destino: tch.location, usuario: tch.session_token, fuente: 'supabase' });
    if (ev) events.push(ev);
  }
  return events;
}

async function fetchSupabaseAnalytics(catalogMap) {
  if (!isSupabaseConfigured()) return { events: [], registeredUsers: null };
  try {
    const [catRes, sesRes, impRes, tchRes, usrRes] = await Promise.all([
      supabaseRequest('/rest/v1/ad_catalog?select=id,category,title&active=eq.true&limit=200'),
      supabaseRequest('/rest/v1/sessions?select=session_token,started_at&order=started_at.desc&limit=2000'),
      supabaseRequest('/rest/v1/ad_impressions?select=ad_id,session_token,location,shown_at&order=shown_at.desc&limit=2000'),
      supabaseRequest('/rest/v1/ad_touches?select=ad_id,session_token,location,touched_at&order=touched_at.desc&limit=2000'),
      supabaseRequest('/rest/v1/movi_users?select=id&limit=1000')
    ]);
    const events = mapSupabaseAnalyticsRows(
      sesRes.ok ? sesRes.data : [],
      impRes.ok ? impRes.data : [],
      tchRes.ok ? tchRes.data : [],
      catRes.ok ? catRes.data : [],
      catalogMap
    );
    const registeredUsers = usrRes.ok && Array.isArray(usrRes.data) ? usrRes.data.length : null;
    return { events, registeredUsers };
  } catch {
    return { events: [], registeredUsers: null };
  }
}

function parseCaracasDayStartMs(ymd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || '')) return null;
  const ms = Date.parse(`${ymd}T00:00:00-04:00`);
  return Number.isFinite(ms) ? ms : null;
}

function parseRangeQuery(query = {}) {
  const now = new Date();
  const todayDia = caracasParts(now).dia;
  const todayStart = parseCaracasDayStartMs(todayDia);
  const endOfToday = todayStart + 86400000;
  const rango = safeText(query.rango, 16).toLowerCase() || '30d';
  const desdeMsRaw = parseCaracasDayStartMs(query.desde);
  const hastaMsRaw = parseCaracasDayStartMs(query.hasta);
  const vrtRaw = safeText(query.ventana_rt, 8).toLowerCase();
  const ventanaMinutos = vrtRaw === '15m' ? 15 : vrtRaw === '60m' || vrtRaw === '1h' ? 60 : 30;
  if (desdeMsRaw || hastaMsRaw) {
    const d = desdeMsRaw ?? todayStart - 29 * 86400000;
    const h = Math.min(endOfToday, hastaMsRaw ? hastaMsRaw + 86400000 : endOfToday);
    const desdeMs = d < h ? d : h - 86400000;
    const dias = Math.max(1, Math.round((h - desdeMs) / 86400000));
    return { id: 'custom', etiqueta: 'Personalizado', desdeMs, hastaMs: h, dias, ventanaMinutos };
  }
  const presets = {
    '1d': { id: '1d', etiqueta: '24 horas', desdeMs: now.getTime() - 86400000, hastaMs: now.getTime() + 1000, dias: 1 },
    '24h': { id: '1d', etiqueta: '24 horas', desdeMs: now.getTime() - 86400000, hastaMs: now.getTime() + 1000, dias: 1 },
    '7d': { id: '7d', etiqueta: '7 días', desdeMs: todayStart - 6 * 86400000, hastaMs: endOfToday, dias: 7 },
    '14d': { id: '14d', etiqueta: '14 días', desdeMs: todayStart - 13 * 86400000, hastaMs: endOfToday, dias: 14 },
    '30d': { id: '30d', etiqueta: '30 días', desdeMs: todayStart - 29 * 86400000, hastaMs: endOfToday, dias: 30 },
    '90d': { id: '90d', etiqueta: '90 días', desdeMs: todayStart - 89 * 86400000, hastaMs: endOfToday, dias: 90 },
    todo: { id: 'todo', etiqueta: 'Todo el periodo', desdeMs: null, hastaMs: endOfToday, dias: 0 },
    all: { id: 'todo', etiqueta: 'Todo el periodo', desdeMs: null, hastaMs: endOfToday, dias: 0 }
  };
  return { ...(presets[rango] || presets['30d']), ventanaMinutos };
}

function pseudonymize(id, salt) {
  if (!id || id === 'anonimo') return 'anonimo';
  const digest = crypto.createHmac('sha256', salt).update(`analitica:${id}`).digest('hex');
  return `u_${digest.slice(0, 10)}`;
}

function createUserAcc(id) {
  return {
    id,
    sesiones: 0,
    eventos: 0,
    visitas: new Map(),
    rutas: new Map(),
    impresiones: new Map(),
    vistas: new Map(),
    clicks: new Map(),
    tipos: new Map(),
    msAnuncio: 0,
    horas: new Array(24).fill(0),
    ultimaMs: 0
  };
}

function bumpMap(map, key, inc = 1) {
  if (!key) return;
  map.set(key, (map.get(key) || 0) + inc);
}

function createAggState(catalogMap) {
  const destinosMap = new Map();
  for (const d of Object.values(DESTINOS)) {
    destinosMap.set(d.id, { id: d.id, nombre: d.nombre, lat: d.lat, lng: d.lng, visitas: 0, usuarios: 0, rutas: 0, share: 0, sesiones: 0 });
  }
  return {
    catalogMap,
    totales: {
      usuarios_registrados: 0, usuarios_activos: 0, sesiones: 0, eventos: 0, impresiones: 0,
      vistas: 0, clicks: 0, ctr: 0, permanencia_ms: 0, retencion: 0, cobertura_destinos: 0,
      eventos_beta: 0, busquedas: 0, interacciones_ui: 0, errores_ui: 0, duracion_sesion_ms: 0
    },
    horas: new Array(24).fill(0),
    canalesMap: new Map(),
    seccionesMap: new Map(),
    destinosMap,
    anunciosMap: new Map(),
    tiposMap: new Map(),
    usersMap: new Map(),
    serieMap: new Map(),
    funnel: { dest: new Set(), ruta: new Set(), imp: new Set(), click: new Set() },
    durCount: 0,
    durSum: 0
  };
}

function getOrCreateAd(state, id, catHint) {
  if (!state.anunciosMap.has(id)) {
    const cat = state.catalogMap.get(id);
    state.anunciosMap.set(id, {
      id, titulo: cat?.titulo || id, categoria: cat?.categoria || catHint || 'totem',
      impresiones: 0, vistas: 0, clicks: 0, ctr: 0, permanencia_ms: 0, usuarios: 0
    });
  }
  return state.anunciosMap.get(id);
}

function getOrCreateTipo(state, categoria) {
  const key = categoria || 'general';
  if (!state.tiposMap.has(key)) {
    state.tiposMap.set(key, { categoria: key, impresiones: 0, vistas: 0, clicks: 0, ctr: 0, permanencia_ms: 0 });
  }
  return state.tiposMap.get(key);
}

function isUiInteraction(tipo) {
  return tipo.startsWith('click_') || tipo.startsWith('modal_')
    || ['mapa_interaccion', 'idioma', 'accesibilidad', 'filtro', 'tutorial_inicio', 'tutorial_paso', 'tutorial_fin'].includes(tipo);
}

function accumulateCore(state, e) {
  state.totales.eventos += 1;
  if (e.fuente === 'beta-seed') state.totales.eventos_beta += 1;
  if (e.hora >= 0 && e.hora < 24) state.horas[e.hora] += 1;
  if (isUiInteraction(e.tipo)) state.totales.interacciones_ui += 1;
  if (e.tipo === 'busqueda') state.totales.busquedas += 1;
  if (e.tipo === 'error_ui') state.totales.errores_ui += 1;
  if (e.tipo === 'sesion_duracion' && e.ms > 0) { state.durSum += e.ms; state.durCount += 1; }
  if (!state.canalesMap.has(e.tipo)) state.canalesMap.set(e.tipo, { canal: e.tipo, eventos: 0, users: new Set() });
  const canal = state.canalesMap.get(e.tipo);
  canal.eventos += 1;
  if (e.usuario) canal.users.add(e.usuario);
  if (e.seccion) {
    if (!state.seccionesMap.has(e.seccion)) state.seccionesMap.set(e.seccion, { seccion: e.seccion, eventos: 0, users: new Set() });
    const sec = state.seccionesMap.get(e.seccion);
    sec.eventos += 1;
    if (e.usuario) sec.users.add(e.usuario);
  }
}

function accumulateSerieAndUser(state, e) {
  if (!state.serieMap.has(e.dia)) {
    state.serieMap.set(e.dia, { dia: e.dia, sesiones: 0, eventos: 0, users: new Set(), impresiones: 0, clicks: 0 });
  }
  const dia = state.serieMap.get(e.dia);
  dia.eventos += 1;
  if (e.usuario) dia.users.add(e.usuario);
  if (e.tipo === 'sesion') dia.sesiones += 1;
  if (e.tipo === 'anuncio_impresion') dia.impresiones += 1;
  if (e.tipo === 'anuncio_click' || e.tipo === 'anuncio_info') dia.clicks += 1;
  if (!state.usersMap.has(e.usuario)) state.usersMap.set(e.usuario, createUserAcc(e.usuario));
  const u = state.usersMap.get(e.usuario);
  u.eventos += 1;
  if (e.tMs > u.ultimaMs) u.ultimaMs = e.tMs;
  if (e.hora >= 0 && e.hora < 24) u.horas[e.hora] += 1;
  if (e.categoria) bumpMap(u.tipos, e.categoria);
  return u;
}

function accumulateDestAndRoute(state, u, e) {
  if (e.tipo === 'destino' && e.destino) {
    bumpMap(u.visitas, e.destino);
    state.funnel.dest.add(e.usuario);
    const d = state.destinosMap.get(e.destino);
    if (d) { d.visitas += 1; d.sesiones += 1; }
  }
  if ((e.tipo === 'ruta' || e.tipo === 'ruta_calculada') && e.destino) {
    bumpMap(u.rutas, e.destino);
    state.funnel.ruta.add(e.usuario);
    const d = state.destinosMap.get(e.destino);
    if (d) d.rutas += 1;
  }
}

function accumulateAdEvent(state, u, e) {
  if (e.tipo === 'anuncio_impresion' && e.anuncio) {
    bumpMap(u.impresiones, e.anuncio);
    state.funnel.imp.add(e.usuario);
    getOrCreateAd(state, e.anuncio, e.categoria).impresiones += 1;
    getOrCreateTipo(state, e.categoria).impresiones += 1;
    state.totales.impresiones += 1;
  }
  if (e.tipo === 'anuncio_vista' && e.anuncio) {
    bumpMap(u.vistas, e.anuncio);
    u.msAnuncio += e.ms;
    const ad = getOrCreateAd(state, e.anuncio, e.categoria);
    ad.vistas += 1;
    ad.permanencia_ms += e.ms;
    const tp = getOrCreateTipo(state, e.categoria);
    tp.vistas += 1;
    tp.permanencia_ms += e.ms;
    state.totales.vistas += 1;
  }
  if ((e.tipo === 'anuncio_click' || e.tipo === 'anuncio_info') && e.anuncio) {
    bumpMap(u.clicks, e.anuncio);
    state.funnel.click.add(e.usuario);
    getOrCreateAd(state, e.anuncio, e.categoria).clicks += 1;
    getOrCreateTipo(state, e.categoria).clicks += 1;
    state.totales.clicks += 1;
  }
}

function accumulateEvent(state, e) {
  accumulateCore(state, e);
  const u = accumulateSerieAndUser(state, e);
  if (e.tipo === 'sesion') { u.sesiones += 1; state.totales.sesiones += 1; }
  accumulateDestAndRoute(state, u, e);
  accumulateAdEvent(state, u, e);
}

function finalizeAdsAndTypes(state) {
  const usersByAd = new Map();
  for (const u of state.usersMap.values()) {
    for (const adId of u.impresiones.keys()) {
      if (!usersByAd.has(adId)) usersByAd.set(adId, new Set());
      usersByAd.get(adId).add(u.id);
    }
  }
  const anuncios = Array.from(state.anunciosMap.values()).map((a) => ({
    ...a,
    ctr: a.impresiones > 0 ? a.clicks / a.impresiones : 0,
    permanencia_ms: a.vistas > 0 ? Math.round(a.permanencia_ms / a.vistas) : 0,
    usuarios: usersByAd.get(a.id)?.size || 0
  })).sort((a, b) => (b.clicks - a.clicks) || (b.impresiones - a.impresiones));
  const tipos = Array.from(state.tiposMap.values()).map((t) => ({
    ...t,
    ctr: t.impresiones > 0 ? t.clicks / t.impresiones : 0,
    permanencia_ms: t.vistas > 0 ? Math.round(t.permanencia_ms / t.vistas) : 0
  })).sort((a, b) => b.impresiones - a.impresiones);
  return { anuncios, tipos };
}

function finalizeDestinations(state) {
  let totalVisitas = 0;
  const usersByDest = new Map();
  for (const d of state.destinosMap.values()) totalVisitas += d.visitas;
  for (const u of state.usersMap.values()) {
    for (const [id, n] of u.visitas.entries()) {
      if (n <= 0) continue;
      if (!usersByDest.has(id)) usersByDest.set(id, new Set());
      usersByDest.get(id).add(u.id);
    }
  }
  let cobertura = 0;
  const destinos = Array.from(state.destinosMap.values()).map((d) => {
    if (d.visitas > 0) cobertura += 1;
    return { ...d, usuarios: usersByDest.get(d.id)?.size || 0, share: totalVisitas > 0 ? d.visitas / totalVisitas : 0 };
  }).sort((a, b) => b.visitas - a.visitas);
  state.totales.cobertura_destinos = cobertura;
  return destinos;
}

function topKey(map) {
  let best = '';
  let max = 0;
  for (const [k, v] of map.entries()) {
    if (v > max) { best = k; max = v; }
  }
  return best;
}

function userCtr(u) {
  let imp = 0;
  let clk = 0;
  for (const n of u.impresiones.values()) imp += n;
  for (const n of u.clicks.values()) clk += n;
  return imp > 0 ? clk / imp : 0;
}

function userPermMs(u) {
  let vistas = 0;
  for (const n of u.vistas.values()) vistas += n;
  return vistas > 0 ? Math.round(u.msAnuncio / vistas) : 0;
}

function classifySegment(destino, tipo, eventos, ctr) {
  if (tipo === 'food') return { etiqueta: 'Cazador gastronómico', descripcion: 'Se inclina por anuncios de comida y zonas de restaurantes.' };
  if (tipo === 'mall') return { etiqueta: 'Comprador de centro comercial', descripcion: 'Responde a promociones de tiendas y centros comerciales.' };
  if (tipo === 'event') return { etiqueta: 'Buscador de eventos', descripcion: 'Se interesa por actividades y ferias cercanas.' };
  if (eventos >= 8) return { etiqueta: 'Usuario frecuente', descripcion: 'Alta interacción: consulta rutas y anuncios con regularidad.' };
  if (ctr >= 0.2) return { etiqueta: 'Explorador promocional', descripcion: 'Hace clic en una proporción alta de los anuncios que ve.' };
  if (destino) return { etiqueta: `Ruta ${DESTINOS[destino]?.nombre || destino}`, descripcion: 'Concentra su actividad en ese destino.' };
  return { etiqueta: 'Explorador', descripcion: 'Uso general del tótem sin una preferencia dominante.' };
}

function getOrCreateGroup(groups, seg) {
  if (!groups.has(seg.etiqueta)) {
    groups.set(seg.etiqueta, { id: groups.size, etiqueta: seg.etiqueta, descripcion: seg.descripcion, usuarios: 0, destinos: new Map(), tipos: new Map(), anuncios: new Map(), act: 0, ctr: 0, ms: 0 });
  }
  return groups.get(seg.etiqueta);
}

function buildPersonasAndProfiles(state, salt) {
  const groups = new Map();
  const usuarios = [];
  for (const u of state.usersMap.values()) {
    if (u.eventos < 2) continue;
    const destId = topKey(u.visitas);
    const tipoTop = topKey(u.tipos);
    const ctr = userCtr(u);
    const perm = userPermMs(u);
    const seg = classifySegment(destId, tipoTop, u.eventos, ctr);
    const g = getOrCreateGroup(groups, seg);
    const adTop = topKey(u.clicks) || topKey(u.impresiones);
    g.usuarios += 1; g.act += u.eventos; g.ctr += ctr; g.ms += perm;
    if (destId) bumpMap(g.destinos, destId);
    if (tipoTop) bumpMap(g.tipos, tipoTop);
    if (adTop) bumpMap(g.anuncios, adTop);
    usuarios.push({
      id: pseudonymize(u.id, salt), segmento: seg.etiqueta, sesiones: u.sesiones, eventos: u.eventos,
      destino_top: DESTINOS[destId]?.nombre || destId, favoritos: [], anuncio_top: adTop,
      tipo_top: tipoTop, ctr, permanencia_ms: perm, ultima: caracasParts(u.ultimaMs || Date.now()).short
    });
  }
  usuarios.sort((a, b) => b.eventos - a.eventos);
  return { groups, usuarios: usuarios.slice(0, 200) };
}

function finalizePersonasAndAffinity(groups) {
  const personas = [];
  const afinidad = [];
  for (const g of Array.from(groups.values()).sort((a, b) => b.usuarios - a.usuarios)) {
    const destTop = topKey(g.destinos);
    const destName = DESTINOS[destTop]?.nombre || destTop;
    const tipoTop = topKey(g.tipos);
    const avgCtr = g.usuarios > 0 ? g.ctr / g.usuarios : 0;
    const avgMs = g.usuarios > 0 ? Math.round(g.ms / g.usuarios) : 0;
    personas.push({
      id: g.id, etiqueta: g.etiqueta, descripcion: g.descripcion, usuarios: g.usuarios,
      destino_top: destName, tipo_top: tipoTop,
      actividad: g.usuarios > 0 ? Math.round((g.act / g.usuarios) * 10) / 10 : 0,
      ctr: avgCtr, permanencia_ms: avgMs
    });
    afinidad.push({
      segmento: g.etiqueta, usuarios: g.usuarios, categoria_top: tipoTop, ctr: avgCtr,
      permanencia_ms: avgMs, destino_top: destName, anuncio_top: topKey(g.anuncios),
      confianza: Math.min(1, g.usuarios / 10)
    });
  }
  return { personas, afinidad };
}

function buildCohortes(usersMap) {
  const c = [0, 0, 0, 0];
  for (const u of usersMap.values()) {
    if (u.sesiones === 1) c[0] += 1;
    else if (u.sesiones >= 2 && u.sesiones <= 3) c[1] += 1;
    else if (u.sesiones >= 4 && u.sesiones <= 9) c[2] += 1;
    else if (u.sesiones >= 10) c[3] += 1;
  }
  return [
    { etiqueta: '1 sesión', usuarios: c[0] },
    { etiqueta: '2 a 3 sesiones', usuarios: c[1] },
    { etiqueta: '4 a 9 sesiones', usuarios: c[2] },
    { etiqueta: '10 o más', usuarios: c[3] }
  ];
}

function buildEmbudo(state) {
  const base = Math.max(1, state.totales.usuarios_activos);
  return [
    { paso: 'Sesiones', usuarios: state.totales.sesiones, tasa: state.totales.sesiones > 0 ? 1 : 0 },
    { paso: 'Con destino', usuarios: state.funnel.dest.size, tasa: state.funnel.dest.size / base },
    { paso: 'Con ruta', usuarios: state.funnel.ruta.size, tasa: state.funnel.ruta.size / base },
    { paso: 'Vio anuncio', usuarios: state.funnel.imp.size, tasa: state.funnel.imp.size / base },
    { paso: 'Click/Info anuncio', usuarios: state.funnel.click.size, tasa: state.funnel.click.size / base }
  ];
}

function countComparativeMetrics(events) {
  const users = new Set();
  let ses = 0;
  let imp = 0;
  let clk = 0;
  for (const e of events) {
    if (e.usuario) users.add(e.usuario);
    if (e.tipo === 'sesion') ses += 1;
    if (e.tipo === 'anuncio_impresion') imp += 1;
    if (e.tipo === 'anuncio_click' || e.tipo === 'anuncio_info') clk += 1;
  }
  return { ev: events.length, ses, usr: users.size, ctr: imp > 0 ? clk / imp : 0 };
}

function buildComparativo(curEvents, prevEvents, periodoLabel) {
  const cur = countComparativeMetrics(curEvents);
  const prev = countComparativeMetrics(prevEvents);
  const mk = (id, label, formato, v, p) => {
    const delta = p !== 0 ? (v - p) / Math.abs(p) : v > 0 ? 1 : 0;
    return { id, etiqueta: `${label} (${periodoLabel})`, valor: v, anterior: p, delta, formato };
  };
  return [
    mk('eventos', 'Eventos', 'numero', cur.ev, prev.ev),
    mk('sesiones', 'Sesiones', 'numero', cur.ses, prev.ses),
    mk('usuarios', 'Usuarios', 'numero', cur.usr, prev.usr),
    mk('ctr', 'CTR', 'porcentaje', cur.ctr, prev.ctr)
  ];
}

function accumulateRtEvent(rt, e, catalogMap) {
  rt.eventos += 1;
  if (e.tMs > rt.lastMs) rt.lastMs = e.tMs;
  if (e.usuario) rt.users.add(e.usuario);
  if (e.tipo === 'sesion') rt.sesiones += 1;
  if (!rt.tipos.has(e.tipo)) rt.tipos.set(e.tipo, { canal: e.tipo, eventos: 0, users: new Set() });
  rt.tipos.get(e.tipo).eventos += 1;
  if (e.usuario) rt.tipos.get(e.tipo).users.add(e.usuario);
  if (e.anuncio) {
    if (!rt.ads.has(e.anuncio)) rt.ads.set(e.anuncio, { id: e.anuncio, titulo: catalogMap.get(e.anuncio)?.titulo || e.anuncio, eventos: 0, clicks: 0 });
    rt.ads.get(e.anuncio).eventos += 1;
    if (e.tipo === 'anuncio_click' || e.tipo === 'anuncio_info') rt.ads.get(e.anuncio).clicks += 1;
  }
  if (e.destino) {
    if (!rt.dests.has(e.destino)) rt.dests.set(e.destino, { id: e.destino, nombre: DESTINOS[e.destino]?.nombre || e.destino, eventos: 0 });
    rt.dests.get(e.destino).eventos += 1;
  }
  const hhmm = caracasParts(e.tMs).hhmm;
  rt.minCounts.set(hhmm, (rt.minCounts.get(hhmm) || 0) + 1);
}

function buildRealtimeBuckets(allEvents, desdeMs, nowMs, ventanaMinutos, catalogMap) {
  const rt = { users: new Set(), tipos: new Map(), ads: new Map(), dests: new Map(), minCounts: new Map(), sesiones: 0, eventos: 0, lastMs: 0, ventanaMinutos };
  for (const e of allEvents) {
    if (e.tMs >= desdeMs && e.tMs <= nowMs) accumulateRtEvent(rt, e, catalogMap);
  }
  return rt;
}

function buildRealtime(allEvents, ventanaMinutos, catalogMap) {
  const nowMs = Date.now();
  const desdeMs = nowMs - ventanaMinutos * 60000;
  const rt = buildRealtimeBuckets(allEvents, desdeMs, nowMs, ventanaMinutos, catalogMap);
  const minutos = [];
  for (let i = ventanaMinutos - 1; i >= 0; i -= 1) {
    const hhmm = caracasParts(nowMs - i * 60000).hhmm;
    minutos.push({ minuto: hhmm, eventos: rt.minCounts.get(hhmm) || 0 });
  }
  return {
    ventana_minutos: ventanaMinutos,
    desde: caracasParts(desdeMs).full,
    hasta: caracasParts(nowMs).full,
    eventos: rt.eventos,
    usuarios_activos: rt.users.size,
    sesiones: rt.sesiones,
    eventos_por_minuto: Math.round((rt.eventos / Math.max(1, ventanaMinutos)) * 100) / 100,
    ultimo_evento: rt.lastMs ? caracasParts(rt.lastMs).full : undefined,
    por_tipo: Array.from(rt.tipos.values()).map((m) => ({ canal: m.canal, eventos: m.eventos, usuarios: m.users.size })).sort((a, b) => b.eventos - a.eventos).slice(0, 12),
    anuncios: Array.from(rt.ads.values()).sort((a, b) => b.eventos - a.eventos).slice(0, 8),
    destinos: Array.from(rt.dests.values()).sort((a, b) => b.eventos - a.eventos).slice(0, 8),
    minutos
  };
}

function buildCalidadDatos(events, diasConDatos) {
  const tipos = Array.from(new Set(events.map((e) => e.tipo).filter(Boolean))).sort((a, b) => a.localeCompare(b));
  return {
    eventos_totales: events.length,
    eventos_validos: events.length,
    tipos_detectados: tipos,
    primer_evento: events.length ? events[0].dia : undefined,
    ultimo_evento: events.length ? events[events.length - 1].dia : undefined,
    dias_con_datos: diasConDatos
  };
}

function finalizeTotals(state, registeredUsers) {
  let activos = 0;
  let retenidos = 0;
  let msTotal = 0;
  let vistasTotal = 0;
  for (const u of state.usersMap.values()) {
    if (u.eventos === 0) continue;
    activos += 1;
    if (u.sesiones >= 2) retenidos += 1;
    msTotal += u.msAnuncio;
    for (const v of u.vistas.values()) vistasTotal += v;
  }
  const t = state.totales;
  t.usuarios_registrados = Number(registeredUsers) || 0;
  t.usuarios_activos = activos;
  t.ctr = t.impresiones > 0 ? t.clicks / t.impresiones : 0;
  t.permanencia_ms = vistasTotal > 0 ? Math.round(msTotal / vistasTotal) : 0;
  t.retencion = activos > 0 ? retenidos / activos : 0;
  t.duracion_sesion_ms = state.durCount > 0 ? Math.round(state.durSum / state.durCount) : 0;
}

function buildSeriesAndLists(state) {
  const serie_diaria = Array.from(state.serieMap.values())
    .map((p) => ({ dia: p.dia, sesiones: p.sesiones, eventos: p.eventos, usuarios: p.users.size, impresiones: p.impresiones, clicks: p.clicks }))
    .sort((a, b) => a.dia.localeCompare(b.dia)).slice(-366);
  const canales = Array.from(state.canalesMap.values())
    .map((c) => ({ canal: c.canal, eventos: c.eventos, usuarios: c.users.size, valor: c.eventos }))
    .sort((a, b) => b.eventos - a.eventos);
  const secciones = Array.from(state.seccionesMap.values())
    .map((s) => ({ seccion: s.seccion, eventos: s.eventos, usuarios: s.users.size }))
    .sort((a, b) => b.eventos - a.eventos).slice(0, 20);
  return { serie_diaria, canales, secciones };
}

function assembleSnapshot({ allEvents, range, registeredUsers, catalogMap, hasBeta, salt }) {
  const events = allEvents.filter((e) => (range.desdeMs == null || e.tMs >= range.desdeMs) && (range.hastaMs == null || e.tMs < range.hastaMs));
  const dur = range.id === 'todo' ? 30 * 86400000 : range.hastaMs - range.desdeMs;
  const compEnd = range.id === 'todo' ? range.hastaMs : range.desdeMs;
  const prevEvents = allEvents.filter((e) => e.tMs >= compEnd - dur && e.tMs < compEnd);
  const compEvents = range.id === 'todo' ? allEvents.filter((e) => e.tMs >= compEnd - dur && e.tMs < compEnd) : events;
  const periodoComp = range.id === 'todo' ? '30d previos' : `${range.etiqueta} previos`;
  const state = createAggState(catalogMap);
  for (const e of events) accumulateEvent(state, e);
  const { anuncios, tipos } = finalizeAdsAndTypes(state);
  const destinos = finalizeDestinations(state);
  finalizeTotals(state, registeredUsers);
  const { groups, usuarios } = buildPersonasAndProfiles(state, salt);
  const { personas, afinidad } = finalizePersonasAndAffinity(groups);
  const { serie_diaria, canales, secciones } = buildSeriesAndLists(state);
  return {
    generado: caracasParts(Date.now()).short,
    privacidad: 'Datos agregados y seudonimizados. Sin nombres ni identificadores personales.',
    beta: hasBeta,
    rango: { id: range.id, etiqueta: range.etiqueta, dias: range.dias, desde: range.desdeMs ? caracasParts(range.desdeMs).dia : undefined, hasta: caracasParts(range.hastaMs - 1).dia },
    comparativo_periodo: periodoComp, totales: state.totales, comparativo: buildComparativo(compEvents, prevEvents, periodoComp),
    serie_diaria, anuncios, tipos, destinos, horas: state.horas, personas, usuarios,
    cohortes: buildCohortes(state.usersMap), canales, embudo: buildEmbudo(state), secciones, afinidad,
    calidad_datos: buildCalidadDatos(events, state.serieMap.size),
    tiempo_real: buildRealtime(allEvents, range.ventanaMinutos, catalogMap)
  };
}

function escapeCsvCell(val) {
  const s = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function rowsToCsv(rows) {
  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

function rowsToObjects(rows) {
  if (rows.length < 2) return [];
  const headers = rows[0];
  return rows.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])));
}

function selectExportRows(tipo, snap, allEvents, range, salt) {
  if (tipo === 'resumen') {
    const t = snap.totales;
    return [['metrica', 'valor'], ['rango', snap.rango.etiqueta], ['usuarios_registrados', t.usuarios_registrados], ['usuarios_activos', t.usuarios_activos], ['sesiones', t.sesiones], ['eventos', t.eventos], ['impresiones', t.impresiones], ['vistas', t.vistas], ['clicks', t.clicks], ['ctr', t.ctr.toFixed(6)], ['permanencia_ms', t.permanencia_ms], ['retencion', t.retencion.toFixed(6)]];
  }
  if (tipo === 'serie') return [['dia', 'sesiones', 'eventos', 'usuarios', 'impresiones', 'clicks'], ...snap.serie_diaria.map((p) => [p.dia, p.sesiones, p.eventos, p.usuarios, p.impresiones, p.clicks])];
  if (tipo === 'anuncios') return [['id', 'titulo', 'categoria', 'impresiones', 'vistas', 'clicks', 'ctr', 'permanencia_ms', 'usuarios'], ...snap.anuncios.map((a) => [a.id, a.titulo, a.categoria, a.impresiones, a.vistas, a.clicks, a.ctr.toFixed(6), a.permanencia_ms, a.usuarios])];
  if (tipo === 'destinos') return [['id', 'nombre', 'visitas', 'usuarios', 'rutas', 'share'], ...snap.destinos.map((d) => [d.id, d.nombre, d.visitas, d.usuarios, d.rutas, d.share.toFixed(6)])];
  if (tipo === 'usuarios') return [['id', 'segmento', 'sesiones', 'eventos', 'destino_top', 'anuncio_top', 'tipo_top', 'ctr', 'permanencia_ms', 'ultima'], ...snap.usuarios.map((u) => [u.id, u.segmento, u.sesiones, u.eventos, u.destino_top, u.anuncio_top, u.tipo_top, u.ctr.toFixed(6), u.permanencia_ms, u.ultima])];
  const filtered = allEvents.filter((e) => (range.desdeMs == null || e.tMs >= range.desdeMs) && (range.hastaMs == null || e.tMs < range.hastaMs));
  return [['t', 'tipo', 'usuario', 'destino', 'anuncio', 'categoria', 'ms', 'seccion', 'etiqueta', 'hora', 'dia'], ...filtered.map((e) => [e.tIso, e.tipo, pseudonymize(e.usuario, salt), e.destino, e.anuncio, e.categoria, e.ms, e.seccion, e.etiqueta, e.hora, e.dia])];
}

export class ParadaAnalytics {
  constructor(filePath, options = {}) {
    this.filePath = filePath;
    this.betaFilePath = path.join(path.dirname(filePath), 'beta-eventos.jsonl');
    this.adsFile = options.adsFile || null;
    this.cache = new Map();
    this.salt = process.env.TOTEM_ANALYTICS_SALT || process.env.TOTEM_ADMIN_PASSWORD || 'routapp-parada-salt';
  }

  record(event) {
    const now = new Date();
    const parts = caracasParts(now);
    const clean = {
      t: now.toISOString(),
      ts: now.toISOString(),
      tipo: safeText(event?.tipo || event?.type || 'evento', 64).toLowerCase(),
      usuario: safeText(event?.usuario, 80) || undefined,
      destino: safeText(event?.destino, 64) || undefined,
      anuncio: safeText(event?.anuncio, 64) || undefined,
      categoria: safeText(event?.categoria, 32) || undefined,
      modo: safeText(event?.modo, 16) || undefined,
      ms: event?.ms !== undefined ? clampMs(event.ms) : undefined,
      intencion: safeText(event?.intencion, 32) || undefined,
      etiqueta: safeText(event?.etiqueta || event?.label, 120),
      seccion: safeText(event?.seccion || 'parada', 64),
      hora: parts.hora,
      dia: parts.dia,
      meta: event?.meta && typeof event.meta === 'object' ? event.meta : undefined
    };
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.appendFileSync(this.filePath, `${JSON.stringify(clean)}\n`, 'utf8');
      this.cache.clear();
    } catch {
      // No romper flujo si no se puede escribir disco
    }
    return clean;
  }

  summary() {
    const countsByType = {};
    let total = 0;
    let lastEvents = [];
    if (fs.existsSync(this.filePath)) {
      try {
        const lines = fs.readFileSync(this.filePath, 'utf8').split('\n').filter(Boolean);
        total = lines.length;
        for (const line of lines.slice(-500)) {
          try {
            const obj = JSON.parse(line);
            const k = obj.tipo || obj.type || 'evento';
            countsByType[k] = (countsByType[k] || 0) + 1;
          } catch {
            // ignorar línea malformada
          }
        }
        lastEvents = lines.slice(-10).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
      } catch {
        // sin eventos
      }
    }
    return { total, por_tipo: countsByType, recientes: lastEvents };
  }

  async loadAllEvents() {
    const catalogMap = readAdsCatalog(this.adsFile);
    const mainEvents = readJsonlEvents(this.filePath);
    const betaEvents = readJsonlEvents(this.betaFilePath, 'beta-seed');
    const sb = await fetchSupabaseAnalytics(catalogMap);
    const allEvents = [...mainEvents, ...betaEvents, ...sb.events].sort((a, b) => a.tMs - b.tMs);
    return { allEvents, catalogMap, hasBeta: betaEvents.length > 0, sbUsers: sb.registeredUsers };
  }

  async snapshot(query = {}, registeredFallback = 0) {
    const range = parseRangeQuery(query);
    const cacheKey = `${range.id}|${range.desdeMs}|${range.hastaMs}|${range.ventanaMinutos}`;
    const hit = this.cache.get(cacheKey);
    if (hit && Date.now() - hit.ts < 15000) return hit.snap;
    const { allEvents, catalogMap, hasBeta, sbUsers } = await this.loadAllEvents();
    const snap = assembleSnapshot({
      allEvents,
      range,
      registeredUsers: sbUsers ?? registeredFallback,
      catalogMap,
      hasBeta,
      salt: this.salt
    });
    this.cache.set(cacheKey, { ts: Date.now(), snap });
    return snap;
  }

  async exportData(query = {}, registeredFallback = 0) {
    const tipo = safeText(query.tipo, 24).toLowerCase() || 'eventos';
    const formato = safeText(query.formato, 12).toLowerCase() || 'json';
    const validTipos = new Set(['resumen', 'serie', 'anuncios', 'destinos', 'usuarios', 'eventos']);
    if (!validTipos.has(tipo) || (formato !== 'csv' && formato !== 'json')) return null;
    const range = parseRangeQuery(query);
    const snap = await this.snapshot(query, registeredFallback);
    const { allEvents } = await this.loadAllEvents();
    const rows = selectExportRows(tipo, snap, allEvents, range, this.salt);
    const filename = `analitica_${tipo}.${formato}`;
    const body = formato === 'csv' ? rowsToCsv(rows) : JSON.stringify(rowsToObjects(rows));
    return { filename, contentType: formato === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8', body };
  }
}
