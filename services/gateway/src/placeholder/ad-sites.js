/**
 * Selección de sede publicitaria:
 * - candidatas: solo las sedes del anuncio elegido;
 * - origen: ubicación actual del usuario o del tótem;
 * - preferencia: recorrido peatonal por tiempo, luego distancia;
 * - si el peatonal no cubre origen/destino: recorrido en vehículo particular.
 */
import { metros } from '../lib/consolidated-routes.js';
import { PlaceholderDataError } from './contracts.js';

const mainComponents = new WeakMap();

function insideLimits(point, limits) {
  if (!limits) return true;
  return point.lat >= limits.latMin && point.lat <= limits.latMax &&
    point.lng >= limits.lngMin && point.lng <= limits.lngMax;
}

function actualRoute(graph, from, to, mode) {
  if (!graph || typeof graph.calcularRuta !== 'function') return null;
  const directDistance = metros(from, to);
  if (directDistance <= 5) {
    return {
      duration_min: 0,
      distance_m: Math.round(directDistance),
      source: 'same-location',
      calles: [],
      points: [[from.lat, from.lng], [to.lat, to.lng]]
    };
  }
  const result = graph.calcularRuta(from, to, mode);
  if (!result || result.aprox || !Array.isArray(result.puntos) || result.puntos.length < 2) return null;
  const points = result.puntos.map((point) => [Number(point.lat), Number(point.lng)]);
  if (metros({ lat: points[0][0], lng: points[0][1] }, from) > 10) points.unshift([from.lat, from.lng]);
  const last = points[points.length - 1];
  if (metros({ lat: last[0], lng: last[1] }, to) > 10) points.push([to.lat, to.lng]);
  return {
    duration_min: Number(result.duracion_min),
    distance_m: Number(result.distancia_m),
    source: mode === 'drive' ? 'osm-drive' : 'osm-walk',
    calles: Array.isArray(result.calles) ? result.calles : [],
    points
  };
}

/** Nodos del componente connexo más grande: evita quedar atrapado en un tramo aislado. */
function mainComponent(graph) {
  if (!Array.isArray(graph?.nodos) || !Array.isArray(graph?.ady)) return null;
  if (mainComponents.has(graph)) return mainComponents.get(graph);
  const visited = new Uint8Array(graph.nodos.length);
  let largest = [];
  for (let start = 0; start < graph.nodos.length; start += 1) {
    if (visited[start]) continue;
    const component = [];
    const stack = [start];
    visited[start] = 1;
    while (stack.length) {
      const current = stack.pop();
      component.push(current);
      for (const edge of graph.ady[current] || []) {
        if (!visited[edge.to]) {
          visited[edge.to] = 1;
          stack.push(edge.to);
        }
      }
    }
    if (component.length > largest.length) largest = component;
  }
  mainComponents.set(graph, largest);
  return largest;
}

function nearestInComponent(graph, point, component) {
  let best = null;
  let bestDistance = Infinity;
  for (const index of component) {
    const node = graph.nodos[index];
    const distance = metros(point, node);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = node;
    }
  }
  return best ? { lat: Number(best.lat), lng: Number(best.lng) } : null;
}

function driveRoute(graph, from, to) {
  const direct = actualRoute(graph, from, to, 'drive');
  if (direct) return direct;
  const component = mainComponent(graph);
  if (!component?.length) return null;
  const start = nearestInComponent(graph, from, component);
  const end = nearestInComponent(graph, to, component);
  if (!start || !end) return null;
  const inside = actualRoute(graph, start, end, 'drive');
  if (!inside) return null;
  const connectorDistance = metros(from, start) + metros(end, to);
  return {
    ...inside,
    distance_m: Math.round(inside.distance_m + connectorDistance),
    duration_min: Math.round((inside.duration_min + connectorDistance / 7.8 / 60) * 10) / 10,
    points: [
      [from.lat, from.lng],
      ...inside.points,
      [to.lat, to.lng]
    ]
  };
}

function routeCandidate(graph, anchor, site) {
  const limits = graph?.limites;
  const walkingCovered = insideLimits(anchor, limits) && insideLimits(site, limits);
  const walk = walkingCovered ? actualRoute(graph, anchor, site, 'walk') : null;
  if (walk) return { ...walk, mode: 'walk', is_fallback: false };
  const drive = driveRoute(graph, anchor, site);
  if (drive) {
    return {
      ...drive,
      mode: 'drive',
      is_fallback: true,
      fallback_reason: walkingCovered ? 'walking_route_unavailable' : 'outside_walking_coverage'
    };
  }
  return null;
}

export function findNearestAdSite(ads, adId, anchor, graph) {
  const ad = ads.find((item) => item.id === adId);
  if (!ad) throw Object.assign(new PlaceholderDataError(`Anuncio no encontrado: ${adId}.`), { status: 404 });
  if (!graph) throw Object.assign(new PlaceholderDataError('Red vial local no disponible.'), { status: 503 });
  const origin = { lat: Number(anchor.lat), lng: Number(anchor.lng) };
  if (!Number.isFinite(origin.lat) || !Number.isFinite(origin.lng) ||
      origin.lat < -90 || origin.lat > 90 || origin.lng < -180 || origin.lng > 180) {
    throw Object.assign(new PlaceholderDataError('lat y lng deben ser coordenadas WGS84 válidas.'), { status: 400 });
  }

  const candidates = [];
  for (const site of ad.sites || []) {
    const destination = { lat: Number(site.lat), lng: Number(site.lng) };
    const leg = routeCandidate(graph, origin, destination);
    if (!leg) continue;
    candidates.push({
      site_id: site.id,
      site_name: site.name,
      address: site.address || '',
      lat: destination.lat,
      lng: destination.lng,
      ...leg
    });
  }
  candidates.sort((a, b) =>
    a.duration_min - b.duration_min ||
    a.distance_m - b.distance_m ||
    String(a.site_id).localeCompare(String(b.site_id))
  );
  if (!candidates.length) {
    throw Object.assign(new PlaceholderDataError('No se encontró un recorrido disponible hasta las sedes del anuncio.'), { status: 422 });
  }
  return {
    ad: { id: ad.id, title: ad.title },
    anchor: origin,
    selection_rule: 'menor tiempo; luego menor distancia',
    selected: candidates[0],
    candidates
  };
}
