/**
 * Módulo compartido para el catálogo consolidado de rutas (280 rutas + 2,619 paradas).
 * Fuente única de verdad para ambas superficies: Parada Inteligente y Sistema MoviCaracas.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GATEWAY_ROOT = path.resolve(__dirname, '..', '..');

const DEFAULT_DATA_DIR = path.join(GATEWAY_ROOT, 'data');

export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function loadConsolidatedDataset(dataDir = DEFAULT_DATA_DIR) {
  const filePath = path.join(dataDir, 'maps', 'rutas_consolidadas.json');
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

export function getRoutesByCodeMap(dataset) {
  const byCode = new Map();
  for (const r of dataset.routes) {
    byCode.set(r.route_code.toUpperCase(), r);
  }
  return byCode;
}

export function getUniqueStops(dataset) {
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
  return uniqueStops;
}

export function findNearestStopOnRoute(route, targetLat, targetLng) {
  let bestStop = null;
  let bestStopDist = Infinity;
  for (const s of route.stops || []) {
    const d = metros({ lat: targetLat, lng: targetLng }, { lat: s.lat, lng: s.lng });
    if (d < bestStopDist) {
      bestStopDist = d;
      bestStop = s;
    }
  }
  return { stop: bestStop, distance: bestStopDist };
}

export function findNearestPointOnGeometry(route, targetLat, targetLng) {
  const lines =
    route.geojson?.type === 'MultiLineString'
      ? route.geojson.coordinates
      : route.geojson?.type === 'LineString'
        ? [route.geojson.coordinates]
        : [];

  let bestGeom = null;
  let bestGeomDist = Infinity;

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
          bestGeom = { lat: lat1, lng: lat1 };
        }
      }
    }
  }
  return { point: bestGeom, distance: bestGeomDist };
}

export function getBestStopForRoute(route, targetLat, targetLng) {
  const stopResult = findNearestStopOnRoute(route, targetLat, targetLng);
  const geomResult = findNearestPointOnGeometry(route, targetLat, targetLng);

  if (stopResult.stop && (stopResult.distance <= geomResult.distance + 220 || !geomResult.point)) {
    return {
      lat: stopResult.stop.lat,
      lng: stopResult.stop.lng,
      nombre: stopResult.stop.nombre,
      orden: stopResult.stop.orden || null,
      is_registered_stop: true,
      distance_m: Math.round(stopResult.distance)
    };
  }

  if (geomResult.point) {
    let refLabel = 'Parada más cercana sobre la ruta';
    if (stopResult.stop && stopResult.distance < 1200) {
      refLabel = `Cerca de ${stopResult.stop.nombre}`;
    } else if (route.parroquia) {
      refLabel = `Parada sugerida (${route.parroquia})`;
    }
    return {
      lat: geomResult.point.lat,
      lng: geomResult.point.lng,
      nombre: refLabel,
      orden: null,
      is_registered_stop: false,
      distance_m: Math.round(geomResult.distance)
    };
  }

  return null;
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

export function metros(a, b) {
  const escala = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  const dx = (b.lng - a.lng) * escala * 111320;
  const dy = (b.lat - a.lat) * 111320;
  return Math.hypot(dx, dy);
}

export function extractRouteSegment(route, originStop, destStop) {
  if (!route?.geojson || !originStop || !destStop) return null;

  const rawLines =
    route.geojson.type === 'MultiLineString'
      ? route.geojson.coordinates
      : route.geojson.type === 'LineString'
        ? [route.geojson.coordinates]
        : [];

  const lines = rawLines
    .map((seg) => (seg || []).map(([lng, lat]) => [lat, lng]))
    .filter((seg) => seg.length >= 2);

  if (lines.length === 0) return null;

  let bestChosenPts = null;
  let bestIdxA = 0;
  let bestIdxB = 0;
  let minTotalDist = Infinity;

  for (const pts of lines) {
    let minDistA = Infinity;
    let idxA = 0;
    for (let i = 0; i < pts.length; i++) {
      const d = metros(originStop, { lat: pts[i][0], lng: pts[i][1] });
      if (d < minDistA) {
        minDistA = d;
        idxA = i;
      }
    }

    let minDistB = Infinity;
    let idxB = 0;
    for (let i = 0; i < pts.length; i++) {
      const d = metros(destStop, { lat: pts[i][0], lng: pts[i][1] });
      if (d < minDistB) {
        minDistB = d;
        idxB = i;
      }
    }

    const totalD = minDistA + minDistB;
    if (totalD < minTotalDist) {
      minTotalDist = totalD;
      bestChosenPts = pts;
      bestIdxA = idxA;
      bestIdxB = idxB;
    }
  }

  if (!bestChosenPts) return null;

  const startIdx = Math.min(bestIdxA, bestIdxB);
  const endIdx = Math.max(bestIdxA, bestIdxB);

  let coords =
    bestIdxA <= bestIdxB
      ? bestChosenPts.slice(bestIdxA, bestIdxB + 1)
      : bestChosenPts.slice(bestIdxB, bestIdxA + 1).reverse();

  if (coords.length === 0) return null;

  if (metros({ lat: coords[0][0], lng: coords[0][1] }, originStop) > 15) {
    coords.unshift([originStop.lat, originStop.lng]);
  }
  const lastPt = coords[coords.length - 1];
  if (metros({ lat: lastPt[0], lng: lastPt[1] }, destStop) > 15) {
    coords.push([destStop.lat, destStop.lng]);
  }

  let distance_m = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    distance_m += metros(
      { lat: coords[i][0], lng: coords[i][1] },
      { lat: coords[i + 1][0], lng: coords[i + 1][1] }
    );
  }

  const duration_min = Math.max(1, Math.round(((distance_m / 1000) / 18) * 60));

  const rawStops = [];
  for (const s of route.stops || []) {
    let minSDist = Infinity;
    let sIdx = 0;
    for (let i = 0; i < bestChosenPts.length; i++) {
      const d = metros(s, { lat: bestChosenPts[i][0], lng: bestChosenPts[i][1] });
      if (d < minSDist) {
        minSDist = d;
        sIdx = i;
      }
    }
    if (sIdx >= startIdx && sIdx <= endIdx && minSDist <= 600) {
      rawStops.push({ s, sIdx, sDist: minSDist });
    }
  }

  rawStops.sort((a, b) => (bestIdxA <= bestIdxB ? a.sIdx - b.sIdx : b.sIdx - a.sIdx));

  const segmentStops = [
    {
      nombre: originStop.nombre || originStop.name || 'Origen',
      lat: originStop.lat,
      lng: originStop.lng,
      role: 'board'
    }
  ];

  const seenNames = new Set([norm(originStop.nombre || originStop.name || '')]);

  for (const item of rawStops) {
    const sName = item.s.nombre || '';
    const nName = norm(sName);
    const lastCoord = segmentStops[segmentStops.length - 1];
    const tooCloseToLast = metros(lastCoord, { lat: item.s.lat, lng: item.s.lng }) < 40;
    if (nName && seenNames.has(nName)) continue;
    if (tooCloseToLast) continue;
    if (nName) seenNames.add(nName);

    segmentStops.push({
      nombre: sName,
      lat: item.s.lat,
      lng: item.s.lng,
      role: 'mid'
    });
  }

  const destName = destStop.nombre || destStop.name || 'Destino';
  const lastAdded = segmentStops[segmentStops.length - 1];
  if (segmentStops.length === 1 || metros(lastAdded, destStop) > 20) {
    segmentStops.push({
      nombre: destName,
      lat: destStop.lat,
      lng: destStop.lng,
      role: 'alight'
    });
  } else {
    segmentStops[segmentStops.length - 1].role = 'alight';
  }

  return {
    coords,
    stops: segmentStops,
    distance_m: Math.round(distance_m),
    duration_min
  };
}
