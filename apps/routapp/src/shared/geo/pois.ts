/**
 * POIs compartidos para el mapa unificado (UnifiedCaracasMap).
 * Consulta el endpoint `/api/pois` del gateway y agrupa los `kind` de OSM
 * en exactamente 10 categorías para la superficie kiosk.
 */

import { hav } from './geoClient';

export interface Poi {
  id: string;
  nombre: string;
  kind: string;
  lat: number;
  lng: number;
  direccion?: string;
  distancia_m?: number;
}

export interface PoiCategory {
  id: string;
  label: string;
  kinds: string[];
}

// Exactamente 10 categorías (requisito duro: "POIs (10 categorías)").
export const POI_CATEGORIES: PoiCategory[] = [
  { id: 'bancos', label: 'Bancos', kinds: ['bank', 'atm'] },
  { id: 'salud', label: 'Salud', kinds: ['hospital', 'clinic', 'pharmacy'] },
  { id: 'comida', label: 'Comida', kinds: ['restaurant', 'fast_food', 'cafe', 'bar', 'bakery'] },
  { id: 'comercios', label: 'Comercios', kinds: ['supermarket', 'mall', 'hardware', 'car_parts'] },
  { id: 'servicios', label: 'Servicios', kinds: ['fuel', 'parking', 'post_office', 'hotel'] },
  { id: 'ocio', label: 'Ocio y cultura', kinds: ['park', 'museum', 'attraction'] },
  { id: 'educacion', label: 'Educación', kinds: ['school', 'university'] },
  { id: 'gobierno', label: 'Gobierno y seguridad', kinds: ['government', 'police', 'fire_station'] },
  { id: 'transporte', label: 'Transporte', kinds: ['subway_entrance', 'station', 'bus_station', 'bus_stop'] },
  { id: 'religioso', label: 'Lugares de culto', kinds: ['place_of_worship'] },
];

export const ALL_POI_KINDS: string[] = POI_CATEGORIES.flatMap((c) => c.kinds);

const CATEGORY_COLORS: Record<string, string> = {
  bancos: '#2563EB',
  salud: '#DC2626',
  comida: '#EA580C',
  comercios: '#7C3AED',
  servicios: '#0891B2',
  ocio: '#16A34A',
  educacion: '#CA8A04',
  gobierno: '#475569',
  transporte: '#0F766E',
  religioso: '#9333EA',
};

/** Color determinista por kind: busca en qué categoría está el kind y devuelve su color. */
export function poiColor(kind: string): string {
  const k = String(kind || '').toLowerCase();
  for (const cat of POI_CATEGORIES) {
    if (cat.kinds.includes(k)) return CATEGORY_COLORS[cat.id] ?? '#64748B';
  }
  return '#64748B';
}

interface PoiResponseShape {
  pois?: Poi[] | null;
  results?: Poi[] | null;
  total?: number;
}

/** Fetch de POIs desde /api/pois. Devuelve [] ante error/ausencia. Filtra por kinds. */
export async function fetchPois(opts?: {
  kinds?: string[];
  lat?: number;
  lng?: number;
  radius_m?: number;
  limit?: number;
}): Promise<Poi[]> {
  // El endpoint /api/pois sirve el JSON completo e ignora los query params
  // (serveStaticJson), así que el filtrado espacial y el límite se aplican
  // aquí, en el cliente.
  const sp = new URLSearchParams();
  if (opts?.kinds?.length) sp.set('kinds', opts.kinds.join(','));
  const qs = sp.toString();

  try {
    const res = await fetch(`/api/pois${qs ? `?${qs}` : ''}`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as PoiResponseShape;
    let list: Poi[] = Array.isArray(data?.pois)
      ? (data.pois as Poi[])
      : Array.isArray(data?.results)
        ? (data.results as Poi[])
        : [];

    list = list
      .map((p) => ({
        ...p,
        id: String(p.id ?? ''),
        nombre: String(p.nombre ?? ''),
        kind: String(p.kind ?? ''),
        lat: Number(p.lat),
        lng: Number(p.lng),
      }))
      .filter((p) => p.id !== '' && Number.isFinite(p.lat) && Number.isFinite(p.lng));

    const allowedKinds = opts?.kinds?.length
      ? new Set(opts.kinds.map((k) => k.toLowerCase()))
      : null;
    if (allowedKinds) {
      list = list.filter((p) => allowedKinds.has(p.kind.toLowerCase()));
    }

    // Filtro espacial por distancia (haversine) y orden por cercanía.
    if (opts?.lat != null && opts?.lng != null) {
      const lat = Number(opts.lat);
      const lng = Number(opts.lng);
      const radiusM = opts.radius_m ?? 4000;
      list = list
        .map((p) => ({
          ...p,
          distancia_m: Math.round(hav([lat, lng], [p.lat, p.lng]) * 1000),
        }))
        .filter((p) => (p.distancia_m ?? Number.POSITIVE_INFINITY) <= radiusM)
        .sort((a, b) => (a.distancia_m ?? 0) - (b.distancia_m ?? 0));
    }

    const limit = opts?.limit ?? 400;
    if (list.length > limit) {
      list = list.slice(0, limit);
    }

    return list;
  } catch {
    return [];
  }
}
