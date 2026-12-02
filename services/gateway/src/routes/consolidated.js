/**
 * Router de rutas consolidadas de Caracas (280 rutas + 2,619 paradas desde
 * rutas_caracas_consolidado.geojson), búsqueda por cercanía con tramo a pie
 * real (OSM A*) desde la parada más cercana y geocodificador de Caracas.
 */
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRoadGraph, metros } from '../parada/routing.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GATEWAY_ROOT = path.resolve(__dirname, '..', '..');

const CARACAS_BBOX = {
  latMin: 10.32,
  latMax: 10.58,
  lngMin: -67.16,
  lngMax: -66.68
};

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function pointToSegmentClosest(pLat, pLng, aLat, aLng, bLat, bLng) {
  const dx = bLng - aLng;
  const dy = bLat - aLat;
  let t = 0;
  if (dx !== 0 || dy !== 0) {
    t = ((pLng - aLng) * dx + (pLat - aLat) * dy) / (dx * dx + dy * dy);
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const cLat = aLat + t * dy;
  const cLng = aLng + t * dx;
  const dist = metros({ lat: pLat, lng: pLng }, { lat: cLat, lng: cLng });
  return { lat: cLat, lng: cLng, dist };
}

function closestPointOnRoute(route, targetLat, targetLng) {
  // 1) Evaluar paradas registradas de la ruta
  let bestStop = null;
  let bestStopDist = Infinity;
  for (const s of route.stops || []) {
    const d = metros({ lat: targetLat, lng: targetLng }, { lat: s.lat, lng: s.lng });
    if (d < bestStopDist) {
      bestStopDist = d;
      bestStop = s;
    }
  }

  // 2) Evaluar trazado real (LineString o MultiLineString)
  let bestGeom = null;
  let bestGeomDist = Infinity;
  const lines =
    route.geojson?.type === 'MultiLineString'
      ? route.geojson.coordinates
      : route.geojson?.type === 'LineString'
        ? [route.geojson.coordinates]
        : [];

  for (const seg of lines) {
    for (let i = 0; i < seg.length; i++) {
      const [lng1, lat1] = seg[i];
      if (i + 1 < seg.length) {
        const [lng2, lat2] = seg[i + 1];
        const hit = pointToSegmentClosest(targetLat, targetLng, lat1, lng1, lat2, lng2);
        if (hit.dist < bestGeomDist) {
          bestGeomDist = hit.dist;
          bestGeom = { lat: Number(hit.lat.toFixed(5)), lng: Number(hit.lng.toFixed(5)) };
        }
      } else {
        const d = metros({ lat: targetLat, lng: targetLng }, { lat: lat1, lng: lng1 });
        if (d < bestGeomDist) {
          bestGeomDist = d;
          bestGeom = { lat: lat1, lng: lng1 };
        }
      }
    }
  }

  // Preferir la parada nombrada si está a <= 220m del punto más cercano en el trazado
  if (bestStop && (bestStopDist <= bestGeomDist + 220 || !bestGeom)) {
    return {
      lat: bestStop.lat,
      lng: bestStop.lng,
      nombre: bestStop.nombre,
      orden: bestStop.orden || null,
      is_registered_stop: true,
      distance_m: Math.round(bestStopDist)
    };
  }

  if (bestGeom) {
    // Etiquetar con referencia de parada cercana si existe
    let refLabel = 'Parada más cercana sobre la ruta';
    if (bestStop && bestStopDist < 1200) {
      refLabel = `Cerca de ${bestStop.nombre}`;
    } else if (route.parroquia) {
      refLabel = `Parada sugerida (${route.parroquia})`;
    }
    return {
      lat: bestGeom.lat,
      lng: bestGeom.lng,
      nombre: refLabel,
      orden: null,
      is_registered_stop: false,
      distance_m: Math.round(bestGeomDist)
    };
  }

  return null;
}

function buildWalkLeg(fromPt, toPt, graph) {
  const straightM = metros(fromPt, toPt);
  if (straightM <= 25) {
    return {
      needed: false,
      distance_m: Math.round(straightM),
      duration_min: 0,
      source: 'direct',
      calles: [],
      points: [
        [fromPt.lat, fromPt.lng],
        [toPt.lat, toPt.lng]
      ]
    };
  }

  // Usar grafo OSM A* real si ambos puntos caen dentro de los límites de caracas.json
  const lim = graph?.limites;
  const insideOsm =
    graph &&
    lim &&
    fromPt.lat >= lim.latMin &&
    fromPt.lat <= lim.latMax &&
    fromPt.lng >= lim.lngMin &&
    fromPt.lng <= lim.lngMax &&
    toPt.lat >= lim.latMin &&
    toPt.lat <= lim.latMax &&
    toPt.lng >= lim.lngMin &&
    toPt.lng <= lim.lngMax &&
    straightM <= 6500;

  if (insideOsm) {
    const r = graph.calcularRuta(fromPt, toPt, 'walk');
    if (r && !r.aprox && Array.isArray(r.puntos) && r.puntos.length >= 2) {
      const pts = r.puntos.map((p) => [p.lat, p.lng]);
      // Conectar extremos exactos si el nodo vial más cercano está a unos metros
      if (metros({ lat: pts[0][0], lng: pts[0][1] }, fromPt) > 10) {
        pts.unshift([fromPt.lat, fromPt.lng]);
      }
      if (metros({ lat: pts[pts.length - 1][0], lng: pts[pts.length - 1][1] }, toPt) > 10) {
        pts.push([toPt.lat, toPt.lng]);
      }
      return {
        needed: true,
        distance_m: Math.round(r.distancia_m),
        duration_min: Math.max(1, Math.round(r.duracion_min)),
        source: 'osm-walk',
        calles: r.calles || [],
        points: pts
      };
    }
  }

  const distRoad = Math.round(straightM * 1.28);
  return {
    needed: true,
    distance_m: distRoad,
    duration_min: Math.max(1, Math.round(distRoad / 75)),
    source: 'estimated-walk',
    calles: [],
    points: [
      [fromPt.lat, fromPt.lng],
      [toPt.lat, toPt.lng]
    ]
  };
}

export function loadConsolidatedDataset(dataDir) {
  const filePath = path.join(dataDir || path.join(GATEWAY_ROOT, 'data'), 'maps', 'rutas_consolidadas.json');
  if (!fs.existsSync(filePath)) return { routes: [], total_rutas: 0, total_paradas: 0 };
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const routes = (parsed.routes || []).map((r) => ({
    ...r,
    _searchHay: norm(
      `${r.route_code} ${r.ref} ${r.name} ${r.ruta_nombre} ${r.operadora} ${r.parroquia} ${r.sentido} ${r.modo} ${r.red} ${r.from} ${r.to} ${(r.paradas_texto || []).join(' ')} ${(r.stops || []).map((s) => s.nombre).join(' ')}`
    )
  }));
  return {
    fuente: parsed.fuente || 'rutas_caracas_consolidado.geojson',
    total_rutas: routes.length,
    total_paradas: parsed.total_paradas || 0,
    routes
  };
}

export function createConsolidatedRoutesRouter({ dataDir, graph: externalGraph } = {}) {
  const router = express.Router();
  const resolvedDataDir = dataDir || path.join(GATEWAY_ROOT, 'data');
  const dataset = loadConsolidatedDataset(resolvedDataDir);
  const byCode = new Map(dataset.routes.map((r) => [r.route_code.toUpperCase(), r]));

  let graph = externalGraph || null;
  if (!graph) {
    const mapFile = path.join(resolvedDataDir, 'maps', 'caracas.json');
    const loaded = loadRoadGraph(mapFile);
    graph = loaded ? loaded.graph : null;
  }

  // Cargar lugares/POIs locales para geocoder rápido
  const localPlaces = [];
  try {
    const dirFile = path.join(resolvedDataDir, 'maps', 'lugares_directorio.json');
    if (fs.existsSync(dirFile)) {
      const d = JSON.parse(fs.readFileSync(dirFile, 'utf8'));
      for (const l of d.lugares || []) {
        if (typeof l.lat === 'number' && typeof l.lng === 'number') {
          localPlaces.push({
            id: l.id || l.name,
            name: l.name,
            address: l.address || 'Caracas',
            kind: l.kind || 'place',
            lat: l.lat,
            lng: l.lng,
            source: 'directorio-local',
            _hay: norm(`${l.name} ${l.address || ''} ${l.kind || ''}`)
          });
        }
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const poisFile = path.join(resolvedDataDir, 'maps', 'pois_caracas.json');
    if (fs.existsSync(poisFile)) {
      const p = JSON.parse(fs.readFileSync(poisFile, 'utf8'));
      const arr = Array.isArray(p) ? p : p.pois || [];
      for (const item of arr) {
        const lat = Number(item.lat ?? item.coordenadas?.[0]);
        const lng = Number(item.lng ?? item.lon ?? item.coordenadas?.[1]);
        const name = String(item.nombre || item.name || '').trim();
        if (name && Number.isFinite(lat) && Number.isFinite(lng)) {
          localPlaces.push({
            id: item.id || `poi-${name}`,
            name,
            address: String(item.direccion || item.zona || item.categoria || 'Caracas'),
            kind: String(item.categoria || item.tipo || 'poi'),
            lat,
            lng,
            source: 'osm-pois',
            _hay: norm(`${name} ${item.direccion || ''} ${item.zona || ''} ${item.categoria || ''}`)
          });
        }
      }
    }
  } catch {
    /* ignore */
  }

  // Índice deduplicado de paradas reales (2,619 paradas)
  const uniqueStops = [];
  const seenStopNames = new Set();
  for (const r of dataset.routes) {
    for (const s of r.stops || []) {
      const key = `${norm(s.nombre)}@${s.lat.toFixed(3)},${s.lng.toFixed(3)}`;
      if (seenStopNames.has(key)) continue;
      seenStopNames.add(key);
      uniqueStops.push({
        id: `stop-${uniqueStops.length + 1}`,
        name: s.nombre,
        address: `${r.parroquia || 'Caracas'} · Parada (${r.operadora})`,
        kind: 'stop',
        lat: s.lat,
        lng: s.lng,
        route_code: r.route_code,
        source: 'rutas-consolidadas',
        _hay: norm(`${s.nombre} ${r.parroquia || ''} ${r.operadora || ''}`)
      });
    }
  }

  const geocodeCache = new Map();

  // 1) Listado / búsqueda de las 280 rutas consolidadas
  router.get('/routes/consolidated', (req, res) => {
    const q = norm(req.query.q);
    const compact = String(req.query.compact || '') === '1';
    const limit = Math.min(300, Math.max(1, Number(req.query.limit) || 280));

    let list = dataset.routes;
    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean);
      list = list.filter((r) => tokens.every((tok) => r._searchHay.includes(tok)));
    }

    const out = list.slice(0, limit).map((r) => {
      const base = {
        route_code: r.route_code,
        ref: r.ref,
        name: r.name,
        ruta_nombre: r.ruta_nombre,
        operadora: r.operadora,
        parroquia: r.parroquia,
        sentido: r.sentido,
        modo: r.modo,
        red: r.red,
        from: r.from,
        to: r.to,
        color: r.color,
        bbox: r.bbox,
        stop_count: r.stops.length || r.paradas_texto.length,
        paradas_texto: r.paradas_texto.slice(0, 40)
      };
      if (!compact) {
        base.stops = r.stops;
        base.geojson = r.geojson;
      }
      return base;
    });

    res.json({
      source: 'rutas-consolidadas',
      total_dataset: dataset.total_rutas,
      total_paradas: dataset.total_paradas,
      count: out.length,
      routes: out
    });
  });

  // 2) Rutas más cercanas a CUALQUIER ubicación [lat, lng] de Caracas + parada más cercana + tramo a pie
  router.get('/routes/nearest', (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'Parámetros lat y lng numéricos son requeridos.' });
    }
    const originLat = Number(req.query.originLat);
    const originLng = Number(req.query.originLng);
    const hasOrigin = Number.isFinite(originLat) && Number.isFinite(originLng);
    const limit = Math.min(15, Math.max(1, Number(req.query.limit) || 8));

    const scored = [];
    for (const r of dataset.routes) {
      // Pre-filtro por bbox con margen de ~10 km (~0.1 deg)
      const [minLng, minLat, maxLng, maxLat] = r.bbox;
      if (lat < minLat - 0.12 || lat > maxLat + 0.12 || lng < minLng - 0.12 || lng > maxLng + 0.12) {
        continue;
      }
      const hit = closestPointOnRoute(r, lat, lng);
      if (!hit) continue;
      let boardHit = null;
      let totalScore = hit.distance_m;
      if (hasOrigin) {
        boardHit = closestPointOnRoute(r, originLat, originLng);
        if (boardHit) {
          // Priorizar rutas que también pasen cerca del origen del usuario
          totalScore = hit.distance_m + boardHit.distance_m * 0.45;
        }
      }
      scored.push({ r, hit, boardHit, totalScore });
    }

    scored.sort((a, b) => a.totalScore - b.totalScore);

    // Deduplicar rutas muy similares (misma operadora + ruta_nombre, quedándonos con el mejor sentido)
    const picked = [];
    const seen = new Set();
    for (const item of scored) {
      const sig = `${norm(item.r.operadora)}|${norm(item.r.ruta_nombre)}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      picked.push(item);
      if (picked.length >= limit) break;
    }

    const matches = picked.map(({ r, hit, boardHit }, idx) => {
      const walkLeg = buildWalkLeg({ lat: hit.lat, lng: hit.lng }, { lat, lng }, idx < 5 ? graph : null);
      const boarding =
        hasOrigin && boardHit
          ? {
              stop: boardHit,
              walk_leg: buildWalkLeg({ lat: originLat, lng: originLng }, { lat: boardHit.lat, lng: boardHit.lng }, idx < 3 ? graph : null)
            }
          : null;

      return {
        route_code: r.route_code,
        ref: r.ref,
        name: r.name,
        ruta_nombre: r.ruta_nombre,
        operadora: r.operadora,
        parroquia: r.parroquia,
        sentido: r.sentido,
        modo: r.modo,
        color: r.color,
        stop_count: r.stops.length || r.paradas_texto.length,
        paradas_texto: r.paradas_texto.slice(0, 40),
        stops: r.stops,
        geojson: r.geojson,
        nearest_stop: hit,
        walk_leg: walkLeg,
        boarding
      };
    });

    res.json({
      destination: { lat, lng },
      origin: hasOrigin ? { lat: originLat, lng: originLng } : null,
      total_evaluated: dataset.total_rutas,
      matches
    });
  });

  // 3) Detalle de una ruta consolidada específica por código
  router.get('/routes/consolidated/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const r = byCode.get(code);
    if (!r) return res.status(404).json({ error: 'Ruta consolidada no encontrada.' });
    const { _searchHay, ...clean } = r;
    res.json({ route: clean });
  });

  // 4) Geocodificador unificado de Caracas (local + Nominatim acotado a Caracas)
  router.get('/geocode', async (req, res) => {
    const qRaw = String(req.query.q || '').trim();
    const q = norm(qRaw);
    if (q.length < 2) return res.json({ query: qRaw, results: [] });

    const tokens = q.split(/\s+/).filter(Boolean);
    const results = [];
    const seen = new Set();

    const pushUnique = (item) => {
      const k = `${norm(item.name)}@${Number(item.lat).toFixed(3)},${Number(item.lng).toFixed(3)}`;
      if (seen.has(k)) return;
      seen.add(k);
      results.push({
        id: item.id,
        name: item.name,
        address: item.address,
        kind: item.kind,
        lat: Number(item.lat),
        lng: Number(item.lng),
        source: item.source
      });
    };

    // a) Lugares y POIs locales de Caracas (priorizar coincidencia en el nombre)
    const matchedLocal = localPlaces
      .filter((p) => tokens.every((t) => p._hay.includes(t)))
      .sort((a, b) => {
        const an = norm(a.name), bn = norm(b.name);
        const aScore = (an === q ? 3 : an.startsWith(q) ? 2 : tokens.every((t) => an.includes(t)) ? 1 : 0);
        const bScore = (bn === q ? 3 : bn.startsWith(q) ? 2 : tokens.every((t) => bn.includes(t)) ? 1 : 0);
        return bScore - aScore;
      });
    for (const p of matchedLocal) {
      pushUnique(p);
      if (results.length >= 6) break;
    }

    // b) Paradas reales de rutas_caracas_consolidado
    const matchedStops = uniqueStops
      .filter((s) => tokens.every((t) => s._hay.includes(t)))
      .sort((a, b) => {
        const an = norm(a.name), bn = norm(b.name);
        const aScore = (an === q ? 3 : an.startsWith(q) ? 2 : tokens.every((t) => an.includes(t)) ? 1 : 0);
        const bScore = (bn === q ? 3 : bn.startsWith(q) ? 2 : tokens.every((t) => bn.includes(t)) ? 1 : 0);
        return bScore - aScore;
      });
    for (const s of matchedStops) {
      pushUnique(s);
      if (results.length >= 10) break;
    }

    // c) Nominatim OSM acotado estrictamente a Caracas si faltan resultados o parece dirección libre
    if (q.length >= 3 && results.length < 6) {
      if (geocodeCache.has(q)) {
        for (const item of geocodeCache.get(q)) pushUnique(item);
      } else {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4000);
        try {
          const url =
            `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&countrycodes=ve&bounded=1` +
            `&viewbox=${CARACAS_BBOX.lngMin},${CARACAS_BBOX.latMax},${CARACAS_BBOX.lngMax},${CARACAS_BBOX.latMin}` +
            `&q=${encodeURIComponent(qRaw + ', Caracas')}`;
          const r = await fetch(url, {
            headers: { 'User-Agent': 'RoutApp-Caracas/1.0 (movicaracas@gmail.com)', 'Accept-Language': 'es' },
            signal: ctrl.signal
          });
          if (r.ok) {
            const arr = await r.json();
            const mapped = (Array.isArray(arr) ? arr : [])
              .map((n, idx) => ({
                id: `nom-${n.place_id || idx}`,
                name: String(n.name || n.display_name?.split(',')[0] || qRaw).trim(),
                address: String(n.display_name || 'Caracas, Venezuela').split(',').slice(0, 3).join(', '),
                kind: String(n.type || n.class || 'address'),
                lat: Number(n.lat),
                lng: Number(n.lon),
                source: 'osm-nominatim'
              }))
              .filter(
                (n) =>
                  Number.isFinite(n.lat) &&
                  Number.isFinite(n.lng) &&
                  n.lat >= CARACAS_BBOX.latMin &&
                  n.lat <= CARACAS_BBOX.latMax &&
                  n.lng >= CARACAS_BBOX.lngMin &&
                  n.lng <= CARACAS_BBOX.lngMax
              );
            geocodeCache.set(q, mapped);
            if (geocodeCache.size > 200) geocodeCache.clear();
            for (const item of mapped) pushUnique(item);
          }
        } catch {
          /* offline fallback solo con resultados locales */
        } finally {
          clearTimeout(timer);
        }
      }
    }

    res.json({ query: qRaw, count: results.length, results: results.slice(0, 10) });
  });

  return router;
}
