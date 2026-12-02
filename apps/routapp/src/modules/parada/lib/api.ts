import type { NearbyPlace, RoutePoint, RouteResponse } from '../data/types';

const API_BASE = '/api';

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.headers ?? {})
    }
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function fetchRoute(
  destino: string,
  modo: 'bus' | 'walk' | 'drive',
  desde?: string,
  alternativas = false
): Promise<RouteResponse | null> {
  try {
    const q = `${API_BASE}/rutas?destino=${encodeURIComponent(destino)}&modo=${modo}` +
      (desde ? `&desde=${encodeURIComponent(desde)}` : '') +
      (alternativas ? '&alternativas=1' : '');
    return await json<RouteResponse>(q);
  } catch {
    return null;
  }
}

export async function fetchRoutePoints(
  destino: string,
  modo: 'bus' | 'walk' | 'drive',
  desde?: string
): Promise<RoutePoint[]> {
  const ruta = await fetchRoute(destino, modo, desde);
  return ruta?.puntos ?? [];
}

// Lugares cercanos para marcar en el mapa (farmacias, comida, comercios...).
export async function fetchPlaces(
  kind: string,
  lat = 10.493031,
  lng = -66.854536,
  consulta = '',
  limit = 12
): Promise<{ places: NearbyPlace[]; source: string }> {
  try {
    const normKind = String(kind || '').trim().toLowerCase();
    const kindParam = normKind && normKind !== 'place' && normKind !== 'all'
      ? `kind=${encodeURIComponent(normKind)}&`
      : '';
    const q = consulta ? `&q=${encodeURIComponent(consulta)}` : '';
    const datos = await json<{ places?: NearbyPlace[] | null; lugares?: NearbyPlace[] | null; source?: string }>(
      `${API_BASE}/places?${kindParam}lat=${lat}&lng=${lng}${q}&limit=${limit}`
    );
    const rawList = Array.isArray(datos?.places)
      ? datos.places
      : (Array.isArray(datos?.lugares) ? datos.lugares : []);
    const list = rawList.map((p) => ({
      ...p,
      distance_m: p.distance_m ?? (p as { distancia_m?: number }).distancia_m,
    }));
    return { places: list, source: datos?.source || (list.length ? 'lugares-directorio' : 'none') };
  } catch {
    return { places: [], source: 'none' };
  }
}

export async function fetchHealth(): Promise<{ estado: string } | null> {
  try {
    return await json<{ estado: string }>(`${API_BASE}/salud`);
  } catch {
    return null;
  }
}

export interface MapStreet { clase: string; puntos: [number, number][]; nombre?: string; }
export interface MapStop { nombre: string; lat: number; lng: number; tipo: string; }
export interface MapData { limites: { latMin:number; latMax:number; lngMin:number; lngMax:number }; calles: MapStreet[]; paradas: MapStop[]; }

let _mapCache: MapData | null = null;
export async function fetchMapData(): Promise<MapData | null> {
  if (_mapCache) return _mapCache;
  try { _mapCache = await json<MapData>(`${API_BASE}/mapa`); return _mapCache; }
  catch { return null; }
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export async function sendChat(
  messages: ChatMessage[],
  opts?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<{ respuesta: string; modelo: string }> {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('totem.token') : null;
  // No se envía `modelo`. Se permite `system` para contexto (nombre de usuario).
  const mensajes = messages
    .filter((m) => m.role === 'user' || m.role === 'assistant' || m.role === 'system')
    .map((m) => ({ role: m.role, content: m.content }))
    // Defensa en profundidad: el backend acepta como maximo 12 mensajes.
    .slice(-12);
  const timeoutMs = Math.max(3000, opts?.timeoutMs ?? 20000);
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => { try { ctrl.abort(); } catch { /* noop */ } }, timeoutMs);
  const onAbort = () => { try { ctrl.abort(); } catch { /* noop */ } };
  if (opts?.signal) {
    if (opts.signal.aborted) ctrl.abort();
    else opts.signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    return await json<{ respuesta: string; modelo: string }>(`${API_BASE}/chat`, {
      method: 'POST',
      credentials: 'include',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ mensajes, surface: 'parada' })
    });
  } finally {
    window.clearTimeout(timer);
    opts?.signal?.removeEventListener('abort', onAbort);
  }
}

export interface MetroEstacion {
  nombre: string;
  transferencia: boolean;
  lat: number | null;
  lng: number | null;
  fuente_coords?: string;
  tipo_osm?: string;
}

export interface MetroLinea {
  linea: string;
  nombre: string;
  estaciones: MetroEstacion[];
}

export interface MetroData {
  fuente?: string;
  metodo?: string;
  generado_en?: string;
  lineas: MetroLinea[];
  resumen?: { lineas: number; estaciones: number; con_coordenadas_osm_local: number; sin_coordenadas: number };
}

let _metroCache: MetroData | null = null;
export async function fetchMetro(): Promise<MetroData | null> {
  if (_metroCache) return _metroCache;
  try {
    _metroCache = await json<MetroData>(`${API_BASE}/metro`);
    return _metroCache;
  } catch {
    return null;
  }
}

let _metrobusCache: MetroData | null = null;
export async function fetchMetrobus(): Promise<MetroData | null> {
  if (_metrobusCache) return _metrobusCache;
  try {
    _metrobusCache = await json<MetroData>(`${API_BASE}/metrobus`);
    return _metrobusCache;
  } catch {
    return null;
  }
}

let _busCache: MetroData | null = null;
export async function fetchBus(): Promise<MetroData | null> {
  if (_busCache) return _busCache;
  try {
    _busCache = await json<MetroData>(`${API_BASE}/bus`);
    return _busCache;
  } catch {
    return null;
  }
}

export interface Poi {
  id: string;
  nombre: string;
  kind: string;
  lat: number;
  lng: number;
  direccion?: string;
  distancia_m?: number;
}

export interface PoiResponse {
  total: number;
  total_fuente?: number;
  resumen?: Record<string, number>;
  kinds?: Record<string, string>;
  pois: Poi[];
}

let _poisCache: PoiResponse | null = null;

function approxMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dx = (lng2 - lng1) * 111320 * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  const dy = (lat2 - lat1) * 110540;
  return Math.hypot(dx, dy);
}

export async function fetchPois(params?: { kind?: string; kinds?: string[]; q?: string; lat?: number; lng?: number; radius_m?: number; limit?: number }): Promise<PoiResponse> {
  const sp = new URLSearchParams();
  if (params?.kind) sp.set('kind', params.kind);
  if (params?.kinds?.length) sp.set('kinds', params.kinds.join(','));
  if (params?.q) sp.set('q', params.q);
  if (params?.lat != null) sp.set('lat', String(params.lat));
  if (params?.lng != null) sp.set('lng', String(params.lng));
  if (params?.radius_m != null) sp.set('radius_m', String(params.radius_m));
  if (params?.limit != null) sp.set('limit', String(params.limit));
  const qs = sp.toString();
  try {
    const raw = _poisCache ?? await json<PoiResponse>(`${API_BASE}/pois${qs ? `?${qs}` : ''}`);
    if (!_poisCache && Array.isArray(raw?.pois) && raw.pois.length > 500) {
      _poisCache = raw;
    }
    let list = Array.isArray(raw?.pois) ? raw.pois : [];
    const allowedKinds = params?.kinds?.length
      ? new Set(params.kinds.map((k) => k.toLowerCase()))
      : (params?.kind ? new Set([params.kind.toLowerCase()]) : null);
    if (allowedKinds) {
      list = list.filter((p) => allowedKinds.has(String(p.kind || '').toLowerCase()));
    }
    if (params?.q) {
      const needle = params.q.toLowerCase();
      list = list.filter((p) => `${p.nombre || ''} ${p.direccion || ''} ${p.kind || ''}`.toLowerCase().includes(needle));
    }
    if (params?.lat != null && params?.lng != null) {
      const radiusM = params.radius_m ?? 3000;
      const withDist = list
        .map((p) => ({ ...p, distancia_m: Math.round(approxMeters(params.lat!, params.lng!, p.lat, p.lng)) }))
        .filter((p) => p.distancia_m <= radiusM)
        .sort((a, b) => a.distancia_m - b.distancia_m);
      list = withDist;
    }
    if (params?.limit != null && list.length > params.limit) {
      list = list.slice(0, params.limit);
    }
    return { ...raw, total: list.length, pois: list };
  } catch {
    return { total: 0, pois: [] };
  }
}
