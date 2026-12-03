export interface StopItem {
  id?: string;
  nombre?: string;
  lat: number;
  lng: number;
  is_registered_stop?: boolean;
}

export interface WalkLeg {
  needed: boolean;
  distance_m: number;
  duration_min: number;
  steps?: Array<{ lat: number; lng: number }>;
}

export interface NearestRouteMatch {
  route_code: string;
  ref?: string;
  name: string;
  color?: string;
  mode?: string;
  geojson?: any;
  stops?: StopItem[];
  nearest_stop?: StopItem;
  walk_leg?: WalkLeg;
  distance_m?: number;
}

export interface NearestResponse {
  origin: { lat: number; lng: number };
  matches: NearestRouteMatch[];
}

export interface ConsolidatedRoute {
  route_code: string;
  ref?: string;
  name: string;
  color?: string;
  mode?: string;
  geojson?: any;
  stops?: StopItem[];
  [key: string]: any;
}

export interface ConsolidatedResponse {
  total_dataset?: number;
  total_rutas?: number;
  total_paradas?: number;
  routes: ConsolidatedRoute[];
}

export interface GeocodeItem {
  id: string;
  name: string;
  lat: number;
  lng: number;
  kind?: string;
  description?: string;
  address?: string;
  source?: string;
  [key: string]: any;
}

// Haversine distance in km
export function hav(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const toRad = (val: number) => (val * Math.PI) / 180;
  const dLa = toRad(b[0] - a[0]);
  const dLo = toRad(b[1] - a[1]);
  const x =
    Math.sin(dLa / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

// Convert GeoJSON LineString or MultiLineString to Leaflet-compatible LatLng arrays
export function geojsonToLatLngLines(geojson: any): Array<Array<[number, number]>> {
  if (!geojson || !geojson.coordinates) return [];
  if (geojson.type === 'LineString') {
    return [geojson.coordinates.map(([lng, lat]: [number, number]) => [lat, lng])].filter(
      (l) => l.length >= 2
    );
  }
  if (geojson.type === 'MultiLineString') {
    return geojson.coordinates
      .map((seg: Array<[number, number]>) => seg.map(([lng, lat]: [number, number]) => [lat, lng]))
      .filter((l: Array<[number, number]>) => l.length >= 2);
  }
  return [];
}

// Fetch consolidated routes (/api/routes/consolidated)
export async function fetchConsolidatedRoutes(compact = true, limit = 300): Promise<ConsolidatedResponse> {
  try {
    const res = await fetch(`/api/routes/consolidated?compact=${compact ? 1 : 0}&limit=${limit}`, {
      credentials: 'include'
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      total_dataset: data.total_dataset || data.total_rutas || 0,
      total_rutas: data.total_rutas || (data.routes ? data.routes.length : 0),
      total_paradas: data.total_paradas || 0,
      routes: Array.isArray(data.routes) ? data.routes : []
    };
  } catch (err) {
    console.warn('fetchConsolidatedRoutes error:', err);
    return { total_dataset: 0, total_rutas: 0, total_paradas: 0, routes: [] };
  }
}

// Fetch single consolidated route detail
export async function fetchConsolidatedRouteDetail(routeCode: string): Promise<ConsolidatedRoute | null> {
  try {
    const res = await fetch(`/api/routes/consolidated/${encodeURIComponent(routeCode)}`, {
      credentials: 'include'
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data && data.route ? data.route : null;
  } catch (err) {
    console.warn('fetchConsolidatedRouteDetail error:', err);
    return null;
  }
}

// Fetch nearest routes (/api/routes/nearest)
export async function fetchNearestRoutes(
  lat: number,
  lng: number,
  originLat?: number,
  originLng?: number,
  limit = 6
): Promise<NearestResponse> {
  try {
    const oq =
      originLat !== undefined && originLng !== undefined
        ? `&originLat=${encodeURIComponent(originLat)}&originLng=${encodeURIComponent(originLng)}`
        : '';
    const url = `/api/routes/nearest?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}${oq}&limit=${limit}`;
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      origin: data.origin || { lat, lng },
      matches: Array.isArray(data.matches) ? data.matches : []
    };
  } catch (err) {
    console.warn('fetchNearestRoutes error:', err);
    return { origin: { lat, lng }, matches: [] };
  }
}

// Geocode query (/api/geocode)
export async function fetchGeocode(query: string, signal?: AbortSignal): Promise<GeocodeItem[]> {
  if (!query || query.trim().length < 2) return [];
  try {
    const res = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`, {
      credentials: 'include',
      signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : [];
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return [];
    }
    console.warn('fetchGeocode error:', err);
    return [];
  }
}

// Walk + Bus leg helpers
export function calculateWalkLeg(from: [number, number], to: [number, number]): WalkLeg {
  const distanceKm = hav(from, to);
  const distance_m = Math.round(distanceKm * 1000);
  // Average walking speed ~ 4.8 km/h (80 m/min)
  const duration_min = Math.max(1, Math.round((distanceKm / 4.8) * 60));
  return {
    needed: distance_m > 5,
    distance_m,
    duration_min,
    steps: [
      { lat: from[0], lng: from[1] },
      { lat: to[0], lng: to[1] }
    ]
  };
}
