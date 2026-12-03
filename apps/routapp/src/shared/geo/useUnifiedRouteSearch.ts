import { useState, useEffect, useRef } from 'react';
import { fetchConsolidatedRoutes, fetchGeocode, ConsolidatedRoute, GeocodeItem } from './geoClient';

export function normSearch(value: string): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function parseCoordsInput(value: string): { lat: number; lng: number } | null {
  const trimmed = String(value || '').trim();
  const match = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number.parseFloat(match[1]);
  const lng = Number.parseFloat(match[2]);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  if (lat >= 10.25 && lat <= 10.65 && lng >= -67.25 && lng <= -66.6) {
    return { lat, lng };
  }
  return null;
}

export interface UnifiedRouteSearchItem {
  kind: 'consolidated_route' | 'place';
  id: string;
  code?: string;
  routeCode?: string;
  name: string;
  sub: string;
  color?: string;
  lat?: number;
  lng?: number;
  source?: string;
  modo?: string;
  stopCount?: number;
  geoRoute?: ConsolidatedRoute;
  geojson?: any;
}

export interface UseUnifiedRouteSearchResult {
  routes: UnifiedRouteSearchItem[];
  places: UnifiedRouteSearchItem[];
  loading: boolean;
  totalCatalog: number;
  totalParadas: number;
  catalogRoutes: ConsolidatedRoute[];
}

let cachedCatalogPromise: Promise<{ total_rutas: number; total_paradas: number; routes: ConsolidatedRoute[] }> | null = null;
let cachedCatalog: { total_rutas: number; total_paradas: number; routes: ConsolidatedRoute[] } | null = null;

function loadSharedCatalog(): Promise<{ total_rutas: number; total_paradas: number; routes: ConsolidatedRoute[] }> {
  if (cachedCatalog) {
    return Promise.resolve(cachedCatalog);
  }
  if (!cachedCatalogPromise) {
    cachedCatalogPromise = fetchConsolidatedRoutes(true, 300)
      .then((resp) => {
        cachedCatalog = {
          total_rutas: resp.total_rutas || (resp.routes ? resp.routes.length : 0),
          total_paradas: resp.total_paradas || 0,
          routes: resp.routes || []
        };
        return cachedCatalog;
      })
      .catch((err) => {
        console.warn('loadSharedCatalog error:', err);
        const fallback = { total_rutas: 0, total_paradas: 0, routes: [] };
        cachedCatalog = fallback;
        return fallback;
      });
  }
  return cachedCatalogPromise;
}

export function useUnifiedRouteSearch(
  query: string,
  options: { limitRoutes?: number; enabled?: boolean } = {}
): UseUnifiedRouteSearchResult {
  const { limitRoutes = 8, enabled = true } = options;

  const [catalogRoutes, setCatalogRoutes] = useState<ConsolidatedRoute[]>(cachedCatalog?.routes || []);
  const [totalCatalog, setTotalCatalog] = useState<number>(cachedCatalog?.total_rutas || 0);
  const [totalParadas, setTotalParadas] = useState<number>(cachedCatalog?.total_paradas || 0);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(!cachedCatalog);

  const [geocodePlaces, setGeocodePlaces] = useState<GeocodeItem[]>([]);
  const [loadingGeocode, setLoadingGeocode] = useState<boolean>(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  // Load catalog on mount if enabled
  useEffect(() => {
    if (enabled === false) return;
    if (cachedCatalog) {
      setCatalogRoutes(cachedCatalog.routes);
      setTotalCatalog(cachedCatalog.total_rutas);
      setTotalParadas(cachedCatalog.total_paradas);
      setLoadingCatalog(false);
      return;
    }

    setLoadingCatalog(true);
    loadSharedCatalog().then((cat) => {
      setCatalogRoutes(cat.routes);
      setTotalCatalog(cat.total_rutas);
      setTotalParadas(cat.total_paradas);
      setLoadingCatalog(false);
    }).catch(() => { setLoadingCatalog(false); });
  }, [enabled]);

  // Handle geocode fetching with debounce
  useEffect(() => {
    if (enabled === false) {
      setGeocodePlaces([]);
      setLoadingGeocode(false);
      return;
    }

    const trimmedQ = String(query || '').trim();
    if (trimmedQ.length < 2 || parseCoordsInput(trimmedQ)) {
      setGeocodePlaces([]);
      setLoadingGeocode(false);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      return;
    }

    setLoadingGeocode(true);
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const ctrl = new AbortController();
    abortControllerRef.current = ctrl;

    const timer = setTimeout(async () => {
      try {
        const items = await fetchGeocode(trimmedQ, ctrl.signal);
        if (!ctrl.signal.aborted) {
          setGeocodePlaces(items);
          setLoadingGeocode(false);
        }
      } catch (err: any) {
        if (!ctrl.signal.aborted) {
          setGeocodePlaces([]);
          setLoadingGeocode(false);
        }
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, enabled]);

  // Filter routes
  const normQ = normSearch(query);
  const tokens = normQ ? normQ.split(/\s+/).filter(Boolean) : [];

  let filteredRoutes: ConsolidatedRoute[] = [];
  if (tokens.length === 0) {
    filteredRoutes = catalogRoutes.slice(0, limitRoutes);
  } else {
    filteredRoutes = catalogRoutes.filter((r) => {
      const searchBlob = normSearch(
        [
          r.route_code || r.code || '',
          r.ref || '',
          r.name || '',
          r.operadora || '',
          r.parroquia || '',
          r.sentido || '',
          r.modo || '',
          Array.isArray(r.paradas_texto) ? r.paradas_texto.join(' ') : (r.paradas_texto || '')
        ].join(' ')
      );
      return tokens.every((token) => searchBlob.includes(token));
    }).slice(0, limitRoutes);
  }

  const routesResult: UnifiedRouteSearchItem[] = filteredRoutes.map((r) => {
    const code = r.ref || r.route_code || r.code || 'RUTA';
    const name = r.name || code;
    const subParts = [r.operadora, r.sentido, r.parroquia].filter(Boolean);
    const stopCount = typeof r.stop_count === 'number' ? r.stop_count : (Array.isArray(r.stops) ? r.stops.length : (typeof r.stopCount === 'number' ? r.stopCount : 0));
    const subPartsWithStops = [...subParts];
    if (stopCount > 0) {
      subPartsWithStops.push(`${stopCount} paradas`);
    }
    const sub = subPartsWithStops.length > 0 ? subPartsWithStops.join(' · ') : (r.modo ? `Modo: ${r.modo}` : 'Ruta consolidada');

    return {
      kind: 'consolidated_route',
      id: r.id || code,
      code,
      routeCode: r.route_code || r.code,
      name,
      sub,
      color: r.color,
      modo: r.modo,
      stopCount,
      geoRoute: r
    };
  });

  // Build places result
  const placesResult: UnifiedRouteSearchItem[] = [];
  const coords = parseCoordsInput(query);
  if (coords) {
    placesResult.push({
      kind: 'place',
      id: `coord-${coords.lat}-${coords.lng}`,
      name: `Coordenada (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,
      sub: 'Caracas · Coordenadas directas',
      lat: coords.lat,
      lng: coords.lng,
      source: 'coords'
    });
  }

  for (const pl of geocodePlaces) {
    const addressStr = pl.address || pl.description || 'Caracas';
    let suffix = '';
    if (pl.source === 'osm-nominatim') {
      suffix = ' · Dirección OSM';
    } else if (pl.source === 'rutas-consolidadas') {
      suffix = ' · Parada registrada';
    }
    const sub = `${addressStr}${suffix}`;

    placesResult.push({
      kind: 'place',
      id: pl.id || `place-${pl.lat}-${pl.lng}`,
      name: pl.name || addressStr,
      sub,
      lat: pl.lat,
      lng: pl.lng,
      source: pl.source,
      geojson: pl.geojson
    });
  }

  return {
    routes: routesResult,
    places: placesResult,
    loading: loadingCatalog || loadingGeocode,
    totalCatalog,
    totalParadas,
    catalogRoutes
  };
}
