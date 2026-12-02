/**
 * Procesa rutas_caracas_consolidado.geojson (280 rutas + 2,619 paradas) en:
 *  - services/gateway/data/maps/rutas_consolidadas.json (compacto con Douglas-Peucker ~18m)
 *  - supabase/seed_rutas_consolidadas.sql (idempotente para public.routes_geojson)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const SRC_GEOJSON =
  process.env.CONSOLIDATED_GEOJSON_PATH ||
  'C:\\Users\\USUARIO\\Documents\\GitHub\\movi-unc-piloto\\rutas_caracas_consolidado.geojson';

const OUT_JSON = path.join(ROOT, 'services/gateway/data/maps/rutas_consolidadas.json');

function sqSegDist(p, a, b) {
  let x = a[0];
  let y = a[1];
  let dx = b[0] - x;
  let dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = b[0];
      y = b[1];
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }
  dx = p[0] - x;
  dy = p[1] - y;
  return dx * dx + dy * dy;
}

function simplifyDP(pts, tol = 0.00018) {
  if (!Array.isArray(pts) || pts.length <= 2) return pts || [];
  const sqTol = tol * tol;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let maxDist = 0;
    let idx = -1;
    for (let i = first + 1; i < last; i++) {
      const d = sqSegDist(pts[i], pts[first], pts[last]);
      if (d > maxDist) {
        idx = i;
        maxDist = d;
      }
    }
    if (maxDist > sqTol && idx !== -1) {
      keep[idx] = 1;
      if (idx - first > 1) stack.push([first, idx]);
      if (last - idx > 1) stack.push([idx, last]);
    }
  }
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push([Number(pts[i][0].toFixed(5)), Number(pts[i][1].toFixed(5))]);
  }
  return out;
}

function colorForMode(modo, red, idx) {
  const m = String(modo || '').toLowerCase();
  const r = String(red || '').toLowerCase();
  if (m.includes('metro') || r.includes('metro de caracas')) return '#D7262E';
  if (m.includes('brt') || r.includes('buscaracas')) return '#1E40AF';
  if (m.includes('metrobus') || r.includes('metrob')) return '#7C3AED';
  const palette = ['#0A3D91', '#1D6FE8', '#0F766E', '#B45309', '#4338CA', '#BE123C', '#0369A1'];
  return palette[idx % palette.length];
}

function routeGroupKey(p) {
  return [
    String(p.operadora || '').trim().toLowerCase(),
    String(p.ruta_nombre || '').trim().toLowerCase(),
    String(p.sentido || '').trim().toLowerCase(),
    String(p.ref || '').trim().toLowerCase(),
    String(p.osm_relation_id || '').trim()
  ].join('|');
}

const raw = JSON.parse(fs.readFileSync(SRC_GEOJSON, 'utf8'));
const features = Array.isArray(raw.features) ? raw.features : [];

// Agrupar paradas por clave de ruta
const stopsByRoute = new Map();
const allStops = [];
let stopIdx = 0;

for (const f of features) {
  if (f.geometry?.type !== 'Point' || !Array.isArray(f.geometry.coordinates)) continue;
  const p = f.properties || {};
  const [lng, lat] = f.geometry.coordinates;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
  const key = routeGroupKey(p);
  const stop = {
    id: `ST-${++stopIdx}`,
    nombre: String(p.parada_nombre || p.parada_normalizada || 'Parada').trim(),
    orden: Number(p.parada_orden) || 0,
    lat: Number(lat.toFixed(5)),
    lng: Number(lng.toFixed(5)),
    parroquia: String(p.parroquia || '').trim(),
    operadora: String(p.operadora || '').trim(),
    ruta_nombre: String(p.ruta_nombre || '').trim(),
    sentido: String(p.sentido || '').trim()
  };
  if (!stopsByRoute.has(key)) stopsByRoute.set(key, []);
  stopsByRoute.get(key).push(stop);
  allStops.push({ ...stop, groupKey: key });
}

const routes = [];
let routeNum = 0;

for (const f of features) {
  const gt = f.geometry?.type;
  if (gt !== 'LineString' && gt !== 'MultiLineString') continue;
  const p = f.properties || {};
  routeNum++;

  let geometry;
  if (gt === 'LineString') {
    const simplified = simplifyDP(f.geometry.coordinates, 0.00018);
    if (simplified.length < 2) continue;
    geometry = { type: 'LineString', coordinates: simplified };
  } else {
    const lines = f.geometry.coordinates
      .map((seg) => simplifyDP(seg, 0.00018))
      .filter((seg) => seg.length >= 2);
    if (!lines.length) continue;
    geometry = { type: 'MultiLineString', coordinates: lines };
  }

  const key = routeGroupKey(p);
  const matchedStops = (stopsByRoute.get(key) || [])
    .slice()
    .sort((a, b) => a.orden - b.orden)
    .map((s) => ({ nombre: s.nombre, orden: s.orden, lat: s.lat, lng: s.lng }));

  const codeBase = p.ref
    ? String(p.ref).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
    : `CCS-${String(routeNum).padStart(3, '0')}`;
  const code = `C${String(routeNum).padStart(3, '0')}${p.ref ? '-' + codeBase.slice(0, 8) : ''}`;

  const operadora = String(p.operadora || p.red || 'Transporte Caracas').trim();
  const rutaNombre = String(p.ruta_nombre || (p.from && p.to ? `${p.from} – ${p.to}` : `Ruta ${routeNum}`)).trim();
  const sentido = String(p.sentido || '').trim();
  const displayName =
    rutaNombre.toLowerCase().includes(operadora.toLowerCase().slice(0, 12)) || !operadora
      ? `${rutaNombre}${sentido ? ` (${sentido})` : ''}`
      : `${operadora} · ${rutaNombre}${sentido ? ` (${sentido})` : ''}`;

  const paradasTexto = Array.isArray(p.paradas_texto)
    ? p.paradas_texto.map((x) => String(x || '').trim()).filter(Boolean)
    : matchedStops.map((s) => s.nombre);

  // Calcular bbox rápida de la ruta para pre-filtrado ultrarrápido
  const flat = geometry.type === 'LineString' ? geometry.coordinates : geometry.coordinates.flat();
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const [lng, lat] of flat) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }

  routes.push({
    route_code: code,
    ref: String(p.ref || '').trim() || code,
    name: displayName,
    ruta_nombre: rutaNombre,
    operadora,
    parroquia: String(p.parroquia || '').trim(),
    sentido,
    modo: String(p.modo || 'bus').trim().toLowerCase(),
    red: String(p.red || '').trim(),
    from: String(p.from || '').trim(),
    to: String(p.to || '').trim(),
    color: colorForMode(p.modo, p.red, routeNum),
    bbox: [Number(minLng.toFixed(5)), Number(minLat.toFixed(5)), Number(maxLng.toFixed(5)), Number(maxLat.toFixed(5))],
    paradas_texto: paradasTexto,
    stops: matchedStops,
    geojson: geometry
  });
}

const payload = {
  fuente: 'rutas_caracas_consolidado.geojson',
  generado_en: new Date().toISOString(),
  total_rutas: routes.length,
  total_paradas: allStops.length,
  routes
};

fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(payload), 'utf8');
const kb = Math.round(fs.statSync(OUT_JSON).size / 1024);
console.log(`BUILT ${OUT_JSON}: ${routes.length} routes, ${allStops.length} stops (${kb} KB)`);
