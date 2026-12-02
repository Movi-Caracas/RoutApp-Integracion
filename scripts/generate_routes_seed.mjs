import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const geo = JSON.parse(fs.readFileSync(path.join(ROOT, 'fuentes/movicaracas/data/geojson/caracas-geo.json'), 'utf8'));
const metro = JSON.parse(fs.readFileSync(path.join(ROOT, 'fuentes/movicaracas/data/geojson/caracas-metro.json'), 'utf8'));
const paradas = JSON.parse(fs.readFileSync(path.join(ROOT, 'fuentes/movicaracas/data/geojson/caracas-paradas.json'), 'utf8'));
const busRutas = JSON.parse(fs.readFileSync(path.join(ROOT, 'services/gateway/data/maps/bus_rutas.json'), 'utf8'));
const metrobusRutas = JSON.parse(fs.readFileSync(path.join(ROOT, 'services/gateway/data/maps/metrobus_rutas.json'), 'utf8'));

function dec(a) {
  const out = [];
  let la = 0;
  let lo = 0;
  for (let i = 0; i < a.length; i += 2) {
    la += a[i];
    lo += a[i + 1];
    out.push([Number((lo / 1e5).toFixed(5)), Number((la / 1e5).toFixed(5))]); // GeoJSON [lng, lat]
  }
  return out;
}

function esc(s) {
  return String(s ?? '').replace(/'/g, "''");
}

const routeDefs = [
  { id: 'R1', code: 'T1', name: 'A.C. Propatria – Casalta – Chacaíto', tag: 'Troncal Este-Oeste', mode: 'sup', color: '#DC2626', vehicle: 'Encava ENT-610', op: 'A.C. Propatria–Casalta' },
  { id: 'R2', code: 'P1', name: 'Piloto Plaza Venezuela – Chacaíto – Petare', tag: 'Piloto oficial', mode: 'sup', color: '#1D6FE8', vehicle: 'Encava ENT-610', op: 'Consorcio Piloto Este' },
  { id: 'R3', code: '102', name: 'Metrobús Línea 102 / 103 (Chacaíto – El Hatillo)', tag: 'Nodo Este – Sur', mode: 'sup', color: '#7C3AED', vehicle: 'Yutong ZK6118', op: 'Metrobús' },
  { id: 'R4', code: 'BRT', name: 'BusCaracas BRT · Corredor Norte-Sur', tag: 'Carril exclusivo', mode: 'brt', color: '#1E40AF', vehicle: 'Yutong ZK6126 BRT', op: 'BusCaracas' },
  { id: 'R5', code: 'SE', name: 'Línea Sur-Este Chacaíto – Baruta – La Trinidad', tag: 'Unión Baruta', mode: 'sup', color: '#EA6A0C', vehicle: 'Encava ENT-510', op: 'Unión Baruta' }
];

const allRoutes = [];

// 1. 5 rutas terrestres/BRT con geometría OSM exacta
for (const r of routeDefs) {
  const coords = dec(geo.routes[r.id].path);
  const stops = (paradas[r.id] || []).map((p, idx) => ({
    orden: idx + 1,
    nombre: p.n,
    lat: p.ll[0],
    lng: p.ll[1],
    key: p.k || null
  }));
  allRoutes.push({
    route_code: r.id,
    name: r.name,
    coords,
    metadata: {
      id: r.id,
      code: r.code,
      tag: r.tag,
      mode: r.mode,
      color: r.color,
      vehicle: r.vehicle,
      operator: r.op,
      source: 'movicaracas-osm',
      stop_count: stops.length,
      stops: stops.map((s) => s.nombre)
    }
  });
}

// 2. 6 líneas del Metro de Caracas con geometría OSM exacta
for (const m of Object.values(metro.lines)) {
  const coords = dec(m.path);
  const stn = Array.isArray(m.stn) ? m.stn : [];
  allRoutes.push({
    route_code: m.id,
    name: m.name,
    coords,
    metadata: {
      id: m.id,
      code: m.code,
      tag: 'Metro de Caracas',
      mode: 'metro',
      color: m.color,
      vehicle: 'Tren CAF / Alsthom',
      operator: 'C.A. Metro de Caracas',
      source: 'movicaracas-metro',
      stop_count: stn.length,
      stops: stn
    }
  });
}

// 3. Corredores Bus + Metrobús adicionales de PI-INNOVA
const pt = {
  las_flores: [-66.9125, 10.5175],
  panteon: [-66.912, 10.5112],
  la_hoyada: [-66.9158, 10.5036],
  roca_tarpeya: [-66.9102, 10.4932],
  la_bandera: [-66.9062, 10.4806],
  los_ilustres: [-66.8935, 10.4825],
  chacaito: [-66.8685, 10.4902],
  chacao: [-66.8545, 10.493],
  altamira: [-66.849, 10.496],
  dos_caminos: [-66.8325, 10.4928],
  cortijos: [-66.824, 10.4908],
  california: [-66.8195, 10.4865],
  petare: [-66.8065, 10.4785],
  pzvzla: [-66.8819, 10.4962],
  sabana_grande: [-66.8765, 10.4954],
  ucv: [-66.8906, 10.4896],
  las_mercedes: [-66.8585, 10.4805],
  bello_monte: [-66.8768, 10.4875],
  el_valle: [-66.905, 10.4685],
  coche: [-66.9235, 10.4478],
  silencio: [-66.9195, 10.506]
};

const extraCoords = {
  BRT1: [pt.las_flores, pt.panteon, pt.la_hoyada, pt.roca_tarpeya, pt.la_bandera, pt.los_ilustres],
  BUS1: [pt.chacaito, pt.chacao, pt.altamira, pt.dos_caminos, pt.cortijos, pt.california, pt.petare],
  BUS2: [pt.silencio, pt.la_hoyada, pt.pzvzla, pt.sabana_grande, pt.chacaito],
  BUS3: [pt.pzvzla, pt.los_ilustres, pt.el_valle, pt.coche],
  MB1: [pt.chacao, pt.las_mercedes],
  MB2: [pt.altamira, pt.chacao],
  MB3: [pt.bello_monte, pt.chacaito],
  MB4: [pt.california, pt.petare],
  MB5: [pt.dos_caminos, pt.cortijos],
  MB6: [pt.pzvzla, pt.ucv, pt.sabana_grande]
};

const extraLines = [
  ...(busRutas.lineas || []).map((l, i) => ({
    code: l.linea || (i === 0 ? 'BRT1' : `BUS${i}`),
    fallbackKey: i === 0 ? 'BRT1' : `BUS${i}`,
    nombre: l.nombre,
    mode: i === 0 ? 'brt' : 'bus',
    color: '#0A3D91',
    op: 'Red Bus Caracas',
    estaciones: (l.estaciones || []).map((e) => e.nombre)
  })),
  ...(metrobusRutas.lineas || []).map((l, i) => ({
    code: l.linea || `MB${i + 1}`,
    fallbackKey: `MB${i + 1}`,
    nombre: l.nombre,
    mode: 'metrobus',
    color: '#2563EB',
    op: 'Metrobús Caracas',
    estaciones: (l.estaciones || []).map((e) => e.nombre)
  }))
];

for (const x of extraLines) {
  const coords = extraCoords[x.code] || extraCoords[x.fallbackKey];
  if (!coords) continue;
  allRoutes.push({
    route_code: x.code,
    name: x.nombre,
    coords,
    metadata: {
      id: x.code,
      code: x.code,
      tag: x.mode === 'metrobus' ? 'Metrobús' : 'Corredor Urbano',
      mode: x.mode,
      color: x.color,
      operator: x.op,
      source: 'pi-innova',
      stop_count: x.estaciones.length,
      stops: x.estaciones
    }
  });
}

const sqlRoutes = [
  '-- RoutApp: 21 rutas GeoJSON completas (MoviCaracas OSM + Metro + PI-INNOVA Bus/Metrobus)',
  'CREATE UNIQUE INDEX IF NOT EXISTS uq_routes_geojson_route_code ON public.routes_geojson (route_code);'
];

for (const r of allRoutes) {
  const geomJson = JSON.stringify({ type: 'LineString', coordinates: r.coords });
  sqlRoutes.push(
    `INSERT INTO public.routes_geojson (name, route_code, metadata, geom, is_public) VALUES ('${esc(r.name)}', '${esc(r.route_code)}', '${esc(JSON.stringify(r.metadata))}'::jsonb, extensions.ST_SetSRID(extensions.ST_GeomFromGeoJSON('${esc(geomJson)}'), 4326), TRUE) ON CONFLICT (route_code) DO UPDATE SET name = EXCLUDED.name, metadata = EXCLUDED.metadata, geom = EXCLUDED.geom, is_public = TRUE;`
  );
}

const sqlStops = ['-- RoutApp: 170 paradas georreferenciadas (R1..R5)'];
let stopCount = 0;
for (const [rutaId, list] of Object.entries(paradas)) {
  list.forEach((p, idx) => {
    const paradaId = `${rutaId}_P${String(idx + 1).padStart(2, '0')}`;
    const esTerm = idx === 0 || idx === list.length - 1 ? 'TRUE' : 'FALSE';
    sqlStops.push(
      `INSERT INTO public.paradas_ruta (parada_id, ruta_id, orden, nombre, es_terminal, ubicacion) VALUES ('${esc(paradaId)}', '${esc(rutaId)}', ${idx + 1}, '${esc(p.n)}', ${esTerm}, extensions.ST_SetSRID(extensions.ST_MakePoint(${Number(p.ll[1])}, ${Number(p.ll[0])}), 4326)::extensions.geography) ON CONFLICT (parada_id) DO UPDATE SET nombre = EXCLUDED.nombre, orden = EXCLUDED.orden, ubicacion = EXCLUDED.ubicacion;`
    );
    stopCount++;
  });
}

const outPath = path.join(ROOT, 'supabase/seed_routes_geojson.sql');
fs.writeFileSync(outPath, `${sqlRoutes.join('\n')}\n\n${sqlStops.join('\n')}\n`, 'utf8');
console.log(`OK: ${allRoutes.length} routes + ${stopCount} stops -> ${outPath} (${Math.round(fs.statSync(outPath).size / 1024)} KB)`);
