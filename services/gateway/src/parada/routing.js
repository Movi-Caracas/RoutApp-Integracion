/**
 * Motor de rutas A* sobre el grafo vial local OSM de Caracas (caracas.json).
 * Portado de fuentes/pi-innova/backend/mapdata.go.
 * Ahora usa el catálogo consolidado (280 rutas + 2,619 paradas) como fuente única.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConsolidatedDataset, getUniqueStops, metros as metrosShared } from '../lib/consolidated-routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GATEWAY_ROOT = path.resolve(__dirname, '..', '..');

const DEFAULT_DATA_DIR = path.join(GATEWAY_ROOT, 'data');

// Destinos fijos de referencia (compatibilidad con clientes existentes)
export const DESTINOS = {
  chacao: { id: 'chacao', nombre: 'Chacao', lat: 10.493031, lng: -66.854536 },
  plaza_venezuela: { id: 'plaza_venezuela', nombre: 'Plaza Venezuela', lat: 10.496234, lng: -66.881876 },
  la_hoyada: { id: 'la_hoyada', nombre: 'La Hoyada', lat: 10.5056, lng: -66.9185 },
  sabana_grande: { id: 'sabana_grande', nombre: 'Sabana Grande', lat: 10.495355, lng: -66.876524 },
  las_mercedes: { id: 'las_mercedes', nombre: 'Las Mercedes', lat: 10.4805, lng: -66.8585 },
  coche: { id: 'coche', nombre: 'Coche', lat: 10.447824, lng: -66.923477 },
  los_simbolos: { id: 'los_simbolos', nombre: 'Los Símbolos', lat: 10.4825, lng: -66.8935 },
  el_valle: { id: 'el_valle', nombre: 'El Valle', lat: 10.468466, lng: -66.904964 },
  ucv: { id: 'ucv', nombre: 'UCV - Ciudad Universitaria', lat: 10.4896, lng: -66.8906 }
};

export const TOTEM_ORIGEN = { lat: 10.493031, lng: -66.854536 };

export function metros(a, b) {
  return metrosShared(a, b);
}

function dentroLimites(lat, lng, lim) {
  if (!lim) return true;
  return lat >= lim.latMin && lat <= lim.latMax && lng >= lim.lngMin && lng <= lim.lngMax;
}

class MinHeap {
  constructor() {
    this.items = [];
  }
  get size() {
    return this.items.length;
  }
  push(node, priority) {
    this.items.push({ node, priority });
    this._bubbleUp(this.items.length - 1);
  }
  pop() {
    if (!this.items.length) return null;
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length) {
      this.items[0] = last;
      this._sinkDown(0);
    }
    return top;
  }
  _bubbleUp(i) {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.items[p].priority <= this.items[i].priority) break;
      [this.items[p], this.items[i]] = [this.items[i], this.items[p]];
      i = p;
    }
  }
  _sinkDown(i) {
    const n = this.items.length;
    while (true) {
      let smallest = i;
      const l = i * 2 + 1;
      const r = l + 1;
      if (l < n && this.items[l].priority < this.items[smallest].priority) smallest = l;
      if (r < n && this.items[r].priority < this.items[smallest].priority) smallest = r;
      if (smallest === i) break;
      [this.items[smallest], this.items[i]] = [this.items[i], this.items[smallest]];
      i = smallest;
    }
  }
}

function factorModo(clase, modo) {
  const c = String(clase || '').toLowerCase();
  if (modo === 'walk') {
    if (c === 'motorway' || c === 'trunk') return 4.0;
    if (c === 'footway' || c === 'pedestrian' || c === 'residential') return 0.9;
    return 1.0;
  }
  if (modo === 'drive') {
    if (c === 'motorway' || c === 'trunk') return 0.75;
    if (c === 'primary' || c === 'secondary') return 0.9;
    if (c === 'footway' || c === 'pedestrian') return 6.0;
    return 1.1;
  }
  // bus
  if (c === 'primary' || c === 'secondary' || c === 'trunk') return 0.85;
  if (c === 'footway' || c === 'pedestrian') return 5.0;
  return 1.0;
}

function velocidadMps(modo) {
  if (modo === 'walk') return 1.25; // ~4.5 km/h
  if (modo === 'drive') return 7.8; // ~28 km/h urbano
  return 5.0; // bus ~18 km/h con paradas
}

export class RoadGraph {
  constructor(mapJson) {
    this.limites = mapJson.limites || null;
    this.paradas = Array.isArray(mapJson.paradas) ? mapJson.paradas : [];
    this.nodos = [];
    this.ady = [];
    const indices = new Map();

    const agregar = (lat, lng) => {
      const k = `${Math.round(lat * 100000)},${Math.round(lng * 100000)}`;
      const prev = indices.get(k);
      if (prev !== undefined) return prev;
      const idx = this.nodos.length;
      indices.set(k, idx);
      this.nodos.push({ lat, lng });
      this.ady.push([]);
      return idx;
    };

    for (const calle of mapJson.calles || []) {
      let anterior = -1;
      for (const p of calle.puntos || []) {
        if (!Array.isArray(p) || p.length < 2) continue;
        const [lat, lng] = p;
        if (!dentroLimites(lat, lng, this.limites)) {
          anterior = -1;
          continue;
        }
        const actual = agregar(lat, lng);
        if (anterior >= 0 && anterior !== actual) {
          const peso = metros(this.nodos[anterior], this.nodos[actual]);
          const e1 = { to: actual, peso, clase: calle.clase || '', nombre: calle.nombre || '' };
          const e2 = { to: anterior, peso, clase: calle.clase || '', nombre: calle.nombre || '' };
          this.ady[anterior].push(e1);
          this.ady[actual].push(e2);
        }
        anterior = actual;
      }
    }
  }

  nodoCercano(punto) {
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < this.nodos.length; i++) {
      const d = metros(punto, this.nodos[i]);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  calcularRuta(origen, destino, modo = 'bus') {
    const modoNorm = ['bus', 'walk', 'drive'].includes(modo) ? modo : 'bus';
    const speed = velocidadMps(modoNorm);
    const start = this.nodoCercano(origen);
    const goal = this.nodoCercano(destino);

    if (start < 0 || goal < 0) {
      return this._rutaAproximada(origen, destino, modoNorm, speed);
    }

    const n = this.nodos.length;
    const gScore = new Float64Array(n).fill(Infinity);
    const prevNode = new Int32Array(n).fill(-1);
    const prevStreet = new Array(n).fill('');
    const closed = new Uint8Array(n);

    gScore[start] = 0;
    const heap = new MinHeap();
    heap.push(start, metros(this.nodos[start], this.nodos[goal]));

    let found = false;
    while (heap.size > 0) {
      const { node: curr } = heap.pop();
      if (closed[curr]) continue;
      closed[curr] = 1;
      if (curr === goal) {
        found = true;
        break;
      }
      for (const edge of this.ady[curr]) {
        if (closed[edge.to]) continue;
        const tentative = gScore[curr] + edge.peso * factorModo(edge.clase, modoNorm);
        if (tentative < gScore[edge.to]) {
          gScore[edge.to] = tentative;
          prevNode[edge.to] = curr;
          prevStreet[edge.to] = edge.nombre || '';
          const h = metros(this.nodos[edge.to], this.nodos[goal]) * 0.75;
          heap.push(edge.to, tentative + h);
        }
      }
    }

    if (!found) {
      return this._rutaAproximada(origen, destino, modoNorm, speed);
    }

    const pathIdx = [];
    for (let cur = goal; cur !== -1; cur = prevNode[cur]) {
      pathIdx.push(cur);
    }
    pathIdx.reverse();

    const puntos = pathIdx.map((i) => ({ lat: this.nodos[i].lat, lng: this.nodos[i].lng }));
    let distancia = 0;
    for (let i = 1; i < puntos.length; i++) {
      distancia += metros(puntos[i - 1], puntos[i]);
    }

    const calles = [];
    const vistas = new Set();
    for (const idx of pathIdx) {
      const nombre = prevStreet[idx];
      if (nombre && !vistas.has(nombre)) {
        vistas.add(nombre);
        calles.push(nombre);
      }
    }

    const duracionMin = Math.max(1, Math.round((distancia / speed / 60) * 10) / 10);
    return {
      puntos,
      distancia_m: Math.round(distancia),
      duracion_min: duracionMin,
      calles: calles.slice(0, 12),
      paradas: this._paradasCercanas(puntos).slice(0, 8),
      fuente: 'osm-local',
      aprox: false
    };
  }

  _paradasCercanas(puntos) {
    if (!this.paradas.length || !puntos.length) return [];
    const paso = Math.max(1, Math.floor(puntos.length / 15));
    const sample = [];
    for (let i = 0; i < puntos.length; i += paso) sample.push(puntos[i]);
    const out = [];
    for (const par of this.paradas) {
      const p = { lat: par.lat, lng: par.lng };
      if (sample.some((s) => metros(s, p) <= 220)) {
        out.push(par);
      }
    }
    return out;
  }

  _rutaAproximada(origen, destino, _modo, speed) {
    const dist = Math.round(metros(origen, destino) * 1.25);
    return {
      puntos: [
        { lat: origen.lat, lng: origen.lng },
        { lat: destino.lat, lng: destino.lng }
      ],
      distancia_m: dist,
      duracion_min: Math.max(1, Math.round((dist / speed / 60) * 10) / 10),
      calles: [],
      paradas: [],
      fuente: 'osm-aprox',
      aprox: true
    };
  }
}

export function loadRoadGraph(mapFilePath) {
  if (!mapFilePath || !fs.existsSync(mapFilePath)) return null;
  const raw = JSON.parse(fs.readFileSync(mapFilePath, 'utf8'));
  return { graph: new RoadGraph(raw), raw };
}

/**
 * Carga destinos dinámicos desde el catálogo consolidado (paradas únicas).
 * Útil para endpoints que necesiten listar destinos disponibles.
 */
export function loadConsolidatedDestinations(dataDir = DEFAULT_DATA_DIR) {
  const dataset = loadConsolidatedDataset(dataDir);
  const uniqueStops = getUniqueStops(dataset);
  // Convertir a formato DESTINOS compatible
  const destinos = {};
  for (const stop of uniqueStops) {
    const key = stop.name.toLowerCase().replace(/\s+/g, '_').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!destinos[key]) {
      destinos[key] = { id: key, nombre: stop.name, lat: stop.lat, lng: stop.lng };
    }
  }
  return { destinos, total: uniqueStops.length };
}

/**
 * Convierte un par "lat,lng" en un destino válido dentro del área de Caracas.
 */
export function parseCoordDestino(raw) {
  const m = String(raw || '').trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < 10.30 || lat > 10.65 || lng < -67.20 || lng > -66.65) return null;
  return { id: `${lat.toFixed(6)},${lng.toFixed(6)}`, nombre: 'Destino seleccionado', lat, lng };
}

/**
 * Busca un destino por ID en el catálogo consolidado.
 */
export function findDestinationById(id, dataDir = DEFAULT_DATA_DIR) {
  const normalizedId = String(id || '').toLowerCase().trim();
  if (normalizedId === 'yo') {
    return { id: 'chacao', ...TOTEM_ORIGEN, nombre: 'Ubicación actual' };
  }
  // Primero buscar en DESTINOS fijos (compatibilidad)
  if (DESTINOS[normalizedId]) return DESTINOS[normalizedId];
  // Permitir destinos por coordenadas (comercios/POI seleccionados)
  const coord = parseCoordDestino(normalizedId);
  if (coord) return coord;
  // Luego buscar en catálogo consolidado
  const { destinos } = loadConsolidatedDestinations(dataDir);
  return destinos[normalizedId] || null;
}