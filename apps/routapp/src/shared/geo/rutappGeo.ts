/**
 * RUTAPP_GEO — decodificador tipado de la geometría estática de Caracas.
 *
 * El legacy carga en `window.RUTAPP_GEO` (public/sistema/js/rutapp-data.js)
 * los límites de los 5 municipios, el Ávila, las vías, el metro y las rutas
 * base; y en `window.RUTAPP_STREETS` las vías menores (por zoom).
 *
 * Todos los trazados vienen "delta-encoded": pares de enteros acumulados,
 * escalados por 1e5 (lat y lng). `decode()` los convierte a [lat, lng].
 */

export type LatLng = [number, number];
export type Ring = LatLng[];
export type Polygon = Ring[];

export interface GeoRoad {
  name?: string;
  pts: LatLng[];
}

export interface GeoBaseRoute {
  id: string;
  code: string;
  name: string;
  color: string;
  metro: boolean;
  path: LatLng[];
  stops: LatLng[];
}

export interface DecodedGeo {
  bbox: [number, number, number, number];
  munis: Record<string, Polygon[]>;
  avila: Polygon[];
  roads: Record<string, GeoRoad[]>;
  baseRoutes: GeoBaseRoute[];
  streets: LatLng[][];
}

// Metadatos reales de las rutas base (R1..R5). La geometría viene de RUTAPP_GEO.
const ROUTE_META: Record<string, { code: string; name: string; color: string }> = {
  R1: { code: 'T1', name: 'A.C. Propatria – Casalta – Chacaíto', color: '#DC2626' },
  R2: { code: 'P1', name: 'Piloto Plaza Venezuela – Chacaíto – Petare', color: '#1D6FE8' },
  R3: { code: '102', name: 'Metrobús Línea 102 / 103', color: '#7C3AED' },
  R4: { code: 'BRT', name: 'BusCaracas BRT · Corredor Norte-Sur', color: '#1E40AF' },
  R5: { code: 'SE', name: 'Línea Sur-Este Chacaíto – Baruta – La Trinidad', color: '#EA6A0C' },
};

export const DEFAULT_CENTER: LatLng = [10.488, -66.8792];
export const DEFAULT_ZOOM = 12;

// Forma cruda de window.RUTAPP_GEO (todo `unknown`; se decodifica de forma defensiva).
interface RawMetroLine {
  id?: unknown;
  code?: unknown;
  name?: unknown;
  color?: unknown;
  stops?: unknown;
  snap?: unknown;
  path?: unknown;
  stn?: unknown;
}

interface RawRutAppGeo {
  bbox?: unknown;
  munis?: unknown;
  avila?: unknown;
  roads?: unknown;
  routes?: unknown;
  paradas?: unknown;
  metro?: unknown;
}

/** Decodifica un arreglo delta-encoded de enteros (*1e5) a pares [lat, lng]. */
export function decode(a: number[], start = 0): LatLng[] {
  if (!Array.isArray(a) || a.length < start + 2) return [];
  const out: LatLng[] = [];
  let lat = 0;
  let lng = 0;
  for (let i = start; i + 1 < a.length; i += 2) {
    lat += Number(a[i]);
    lng += Number(a[i + 1]);
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

function rawGeo(): RawRutAppGeo | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { RUTAPP_GEO?: RawRutAppGeo | null };
  return w.RUTAPP_GEO ?? null;
}

function toPolygons(raw: unknown): Polygon[] {
  if (!Array.isArray(raw)) return [];
  const out: Polygon[] = [];
  for (const poly of raw) {
    if (!Array.isArray(poly)) continue;
    const rings: Ring[] = [];
    for (const ring of poly) {
      if (Array.isArray(ring)) rings.push(decode(ring as number[]));
    }
    if (rings.length) out.push(rings);
  }
  return out;
}

function toRoads(raw: unknown): Record<string, GeoRoad[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, GeoRoad[]> = {};
  for (const [k, arr] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(arr)) continue;
    out[k] = arr.map((it: unknown): GeoRoad => {
      if (Array.isArray(it) && it.length && typeof it[0] === 'string') {
        return { name: it[0], pts: decode(it.slice(1) as number[]) };
      }
      return { pts: decode(it as number[]) };
    });
  }
  return out;
}

function toParadas(raw: unknown): Record<string, Array<{ n: string; ll: LatLng; k: string | null }>> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, Array<{ n: string; ll: LatLng; k: string | null }>> = {};
  for (const [k, arr] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(arr)) continue;
    out[k] = arr
      .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object')
      .map((p) => {
        const llRaw = Array.isArray(p.ll) ? (p.ll as unknown[]) : [0, 0];
        const ll: LatLng = [Number(llRaw[0]), Number(llRaw[1])];
        return {
          n: String(p.n ?? ''),
          ll,
          k: p.k == null ? null : String(p.k),
        };
      });
  }
  return out;
}

function toBaseRoutes(g: RawRutAppGeo): GeoBaseRoute[] {
  const routes: GeoBaseRoute[] = [];
  const routesRaw = (g.routes as Record<string, { path?: unknown }> | undefined) ?? {};
  const paradas = toParadas(g.paradas);

  for (const id of Object.keys(routesRaw)) {
    const meta = ROUTE_META[id];
    if (!meta) continue;
    const pathRaw = routesRaw[id] && Array.isArray(routesRaw[id].path) ? (routesRaw[id].path as number[]) : [];
    routes.push({
      id,
      code: meta.code,
      name: meta.name,
      color: meta.color,
      metro: false,
      path: decode(pathRaw),
      stops: (paradas[id] || []).map((p) => p.ll),
    });
  }

  const metroRaw = g.metro as { lines?: Record<string, RawMetroLine> } | undefined;
  const lines = (metroRaw && metroRaw.lines) || {};
  for (const [id, ln] of Object.entries(lines)) {
    const snapRaw = Array.isArray(ln.snap) ? ln.snap : [];
    const snap: LatLng[] = (snapRaw as unknown[])
      .filter((s): s is [number, number] => Array.isArray(s))
      .map((s) => [Number(s[0]), Number(s[1])]);
    routes.push({
      id,
      code: String(ln.code ?? id),
      name: String(ln.name ?? id),
      color: String(ln.color ?? '#D7262E'),
      metro: true,
      path: decode(Array.isArray(ln.path) ? (ln.path as number[]) : []),
      stops: snap,
    });
  }
  return routes;
}

/** Vías menores (window.RUTAPP_STREETS), decodificadas. */
export function loadRutAppStreets(): LatLng[][] {
  if (typeof window === 'undefined') return [];
  const w = window as unknown as { RUTAPP_STREETS?: unknown };
  if (!Array.isArray(w.RUTAPP_STREETS)) return [];
  return w.RUTAPP_STREETS.filter((a): a is number[] => Array.isArray(a)).map((a) => decode(a));
}

/**
 * Decodifica todo RUTAPP_GEO a una estructura lista para renderizar.
 * Devuelve `null` si el dataset aún no se ha cargado (p. ej. scripts legacy).
 */
export function loadDecodedGeo(): DecodedGeo | null {
  const g = rawGeo();
  if (!g) return null;
  const bbox: [number, number, number, number] =
    Array.isArray(g.bbox) && g.bbox.length === 4
      ? [Number(g.bbox[0]), Number(g.bbox[1]), Number(g.bbox[2]), Number(g.bbox[3])]
      : [10.34, -67.16, 10.57, -66.69];

  const munisRaw = (g.munis as Record<string, unknown> | undefined) ?? {};
  const munis: Record<string, Polygon[]> = {};
  for (const [k, v] of Object.entries(munisRaw)) munis[k] = toPolygons(v);

  return {
    bbox,
    munis,
    avila: toPolygons(g.avila),
    roads: toRoads(g.roads),
    baseRoutes: toBaseRoutes(g),
    streets: loadRutAppStreets(),
  };
}

/** Límites del mapa con un margen sobre el bbox oficial de Caracas. */
export function caracasBounds(bbox: [number, number, number, number]): [[number, number], [number, number]] {
  return [
    [bbox[0] - 0.02, bbox[1] - 0.03],
    [bbox[2] + 0.02, bbox[3] + 0.03],
  ];
}

let geoScriptPromise: Promise<void> | null = null;

/**
 * Garantiza que `window.RUTAPP_GEO` (y `RUTAPP_STREETS`) estén cargados.
 * En /sistema ya lo carga `index.tsx`; en /parada se inyecta el script legacy
 * bajo demanda. Resuelve incluso si falla la carga (el mapa muestra "sin datos").
 */
export function ensureRutAppGeoLoaded(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  const w = window as unknown as { RUTAPP_GEO?: unknown };
  if (w.RUTAPP_GEO) return Promise.resolve();
  if (!geoScriptPromise) {
    geoScriptPromise = new Promise<void>((resolve) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-rutapp-geo]');
      if (existing) {
        if (existing.dataset.loaded === '1') {
          resolve();
          return;
        }
        existing.addEventListener('load', () => resolve(), { once: true });
        return;
      }
      const s = document.createElement('script');
      s.src = '/sistema/js/rutapp-data.js';
      s.async = false;
      s.dataset.rutappGeo = '1';
      s.onload = () => {
        s.dataset.loaded = '1';
        resolve();
      };
      s.onerror = () => resolve();
      document.head.appendChild(s);
    });
  }
  return geoScriptPromise;
}
