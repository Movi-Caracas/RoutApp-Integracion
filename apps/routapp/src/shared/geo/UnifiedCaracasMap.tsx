import { useEffect, useMemo, useRef, useState } from 'react';
import type { JSX } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { loadDecodedGeo, ensureRutAppGeoLoaded, DEFAULT_CENTER, DEFAULT_ZOOM, caracasBounds } from './rutappGeo';
import type { DecodedGeo, LatLng } from './rutappGeo';
import { geojsonToLatLngLines } from './geoClient';
import type { ConsolidatedRoute, NearestRouteMatch } from './geoClient';
import { useLiveGps } from './useLiveGps';
import type { LiveUnit } from './useLiveGps';
import { POI_CATEGORIES, poiColor, fetchPois } from './pois';
import type { Poi } from './pois';

export type MapSurface = 'kiosk' | 'mobility';

export interface MapIncident {
  id: string;
  type?: string;
  lat: number;
  lng: number;
  title: string;
  confirmed?: boolean;
}

export interface MapTrafficSegment {
  pts: LatLng[];
  level: number; // 0..1
}

export interface MapPlanLeg {
  type: 'ride' | 'walk';
  pts: LatLng[];
  color?: string;
}

export interface MapPlan {
  legs: MapPlanLeg[];
}

export interface ServiceStatus {
  linea?: string;
  nombre?: string;
  estado?: string;
}

export interface MapCustomMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  color?: string;
  radius?: number;
  onClick?: () => void;
}

export interface VerifiedAlert {
  id: string;
  title: string;
  route_code?: string;
}

export interface UnifiedCaracasMapProps {
  surface?: MapSurface;              // default 'mobility'
  height?: number | string;          // default 480
  center?: LatLng;                   // default DEFAULT_CENTER
  zoom?: number;                     // default DEFAULT_ZOOM
  liveUnits?: LiveUnit[];
  consolidatedRoutes?: ConsolidatedRoute[];
  incidents?: MapIncident[];
  traffic?: MapTrafficSegment[];
  plan?: MapPlan;
  consultedRoute?: ConsolidatedRoute | NearestRouteMatch | null;
  selectedRouteCodes?: string[];     // códigos de rutas consolidadas a dibujar explícitamente
  customMarkers?: MapCustomMarker[];
  showNetwork?: boolean;             // si se pasa explícito, inicializa/sincroniza showNetworkState
  initialPoiCategories?: string[];   // ids de categorías POI activas al montar (kiosk); default []
  metroStatus?: ServiceStatus | null;
  metrobusStatus?: ServiceStatus | null;
  verifiedAlerts?: VerifiedAlert[];
  onPick?: (latlng: LatLng) => void;
  pin?: LatLng | null;
  userLocation?: LatLng | null;
  originPoint?: { lat: number; lng: number; label?: string } | null;
  destinationPoint?: { lat: number; lng: number; label?: string } | null;
  theme?: 'light' | 'dark';
}

function chip(label: string, className?: string): JSX.Element {
  return <span className={`ucm-chip ${className ?? ''}`}>{label}</span>;
}

function noDataChip(label: string): JSX.Element {
  return chip(`${label}: sin datos`, 'ucm-chip--nodata');
}

function escapeHtml(value: string): string {
  const map: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return String(value).replace(/[&<>"']/g, (c) => map[c]);
}

export function UnifiedCaracasMap(props: UnifiedCaracasMapProps): JSX.Element {
  const {
    surface = 'mobility',
    height = 480,
    center = DEFAULT_CENTER,
    zoom = DEFAULT_ZOOM,
    liveUnits: liveUnitsProp,
    consolidatedRoutes,
    incidents,
    traffic,
    plan,
    consultedRoute,
    selectedRouteCodes,
    customMarkers,
    showNetwork: showNetworkProp,
    initialPoiCategories = [],
    metroStatus,
    metrobusStatus,
    verifiedAlerts,
    pin,
    userLocation,
    originPoint,
    destinationPoint,
    theme = 'light',
    onPick,
  } = props;

  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const centerRef = useRef(center);
  centerRef.current = center;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  // Geometría base memoizada (carga diferida para /parada).
  const [geo, setGeo] = useState<DecodedGeo | null>(null);

  // Kiosk: POIs state
  const [pois, setPois] = useState<Poi[]>([]);
  const [poisError, setPoisError] = useState<string | null>(null);
  const [poisLoading, setPoisLoading] = useState(false);

  // Mobility: toggle "Red" (red de rutas/vías/tráfico bajo demanda), apagado por defecto.
  const [showNetworkState, setShowNetworkState] = useState(false);
  const showNetwork = showNetworkProp !== undefined ? showNetworkProp : showNetworkState;

  // Kiosk: buscador de sitios + categorías activas (0 por defecto).
  const [poiSearchOpen, setPoiSearchOpen] = useState(false);
  const [enabledPoiCategories, setEnabledPoiCategories] = useState<string[]>(initialPoiCategories);
  const [poiTextFilter, setPoiTextFilter] = useState('');

  // Kiosk: live GPS hook (only for "sin datos" chip)
  const { liveUnits: kioskLiveUnits, loading: gpsLoading } = useLiveGps({
    enabled: surface === 'kiosk',
    intervalMs: 10000,
  });

  // Resolve live units: prop takes precedence, else hook (mobility only)
  const liveUnits = surface === 'mobility' ? (liveUnitsProp ?? []) : kioskLiveUnits;

  // Kinds habilitados a partir de las categorías activadas.
  const enabledPoiKinds = useMemo(
    () => enabledPoiCategories.flatMap((id) => POI_CATEGORIES.find((c) => c.id === id)?.kinds ?? []),
    [enabledPoiCategories]
  );
  const poiKindsKey = enabledPoiKinds.join(',');

  // --- Carga la geometría una vez (memoizada) + carga diferida para /parada ---
  useEffect(() => {
    let alive = true;
    const g = loadDecodedGeo();
    if (g) {
      setGeo(g);
      return undefined;
    }
    ensureRutAppGeoLoaded()
      .then(() => {
        if (alive) setGeo(loadDecodedGeo());
      })
      .catch(() => {
        if (alive) setGeo(null);
      });
    return () => {
      alive = false;
    };
  }, []);

  // --- Map mount (una sola vez) ---
  useEffect(() => {
    const el = elRef.current;
    if (!el) return;

    const geoNow = loadDecodedGeo();
    const maxBounds = geoNow
      ? caracasBounds(geoNow.bbox)
      : ([[10.32, -67.19], [10.63, -66.63]] as [[number, number], [number, number]]);

    const map = L.map(el, {
      zoomControl: false,
      minZoom: 11,
      maxZoom: 17,
      maxBounds,
      maxBoundsViscosity: 1,
    }).setView(centerRef.current, zoomRef.current);

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution(
      '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> (ODbL)'
    );
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 17 }).addTo(map);

    mapRef.current = map;

    map.on('click', (e: L.LeafletMouseEvent) => {
      const cb = onPickRef.current;
      if (cb) cb([e.latlng.lat, e.latlng.lng]);
    });

    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      map.off('click');
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // --- Cambios de vista (sin recrear el mapa) ---
  useEffect(() => {
    const map = mapRef.current;
    if (map) map.setView(center, zoom);
  }, [center[0], center[1], zoom]);

  // --- Base limpia (ambas superficies): polígonos sutiles + vías menores ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !geo) return;

    map.setMaxBounds(caracasBounds(geo.bbox));

    const baseGroup = L.layerGroup().addTo(map);

    // Munis (referencia muy sutil)
    for (const [, polygons] of Object.entries(geo.munis)) {
      for (const poly of polygons) {
        for (const ring of poly) {
          if (ring.length >= 3) {
            L.polygon(ring, {
              color: '#94a3b8',
              weight: 1,
              fillOpacity: 0.08,
              interactive: false,
            }).addTo(baseGroup);
          }
        }
      }
    }

    // Avila (referencia muy sutil)
    for (const poly of geo.avila) {
      for (const ring of poly) {
        if (ring.length >= 3) {
          L.polygon(ring, {
            color: '#16a34a',
            weight: 1,
            fillColor: '#16a34a',
            fillOpacity: 0.12,
            interactive: false,
          }).addTo(baseGroup);
        }
      }
    }

    // Streets (zoom >= 14) — trazo ligero de referencia
    const streetsGroup = L.layerGroup().addTo(map);

    const updateStreets = () => {
      streetsGroup.clearLayers();
      if (map.getZoom() >= 14) {
        for (const street of geo.streets) {
          if (street.length >= 2) {
            L.polyline(street, {
              color: '#cbd5e1',
              weight: 1.2,
              opacity: 0.6,
              interactive: false,
            }).addTo(streetsGroup);
          }
        }
      }
    };

    updateStreets();
    map.on('zoomend', updateStreets);

    return () => {
      map.off('zoomend', updateStreets);
      map.removeLayer(baseGroup);
      map.removeLayer(streetsGroup);
    };
  }, [geo]);

  // --- Red bajo demanda o rutas filtradas seleccionadas ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !geo) return;

    const hasSelected = selectedRouteCodes && selectedRouteCodes.length > 0;
    if (!showNetwork && !hasSelected) return;

    const netGroup = L.layerGroup().addTo(map);

    const roadStyles: Record<string, { color: string; weight: number }> = {
      m: { color: '#334155', weight: 5 },
      p: { color: '#475569', weight: 4 },
      s: { color: '#64748b', weight: 3 },
      w: { color: '#0ea5e9', weight: 2.5 },
      t: { color: '#94a3b8', weight: 1.5 },
    };

    if (showNetwork) {
      for (const [cat, roads] of Object.entries(geo.roads)) {
        const style = roadStyles[cat] ?? { color: '#94a3b8', weight: 2 };
        for (const road of roads) {
          if (road.pts.length >= 2) {
            const pl = L.polyline(road.pts, {
              color: style.color,
              weight: style.weight,
              opacity: 0.7,
              interactive: false,
            }).addTo(netGroup);
            if (road.name) pl.bindTooltip(road.name, { permanent: false, direction: 'center' });
          }
        }
      }
    }

    const lowerSelected = (selectedRouteCodes || []).map((c) => String(c).toLowerCase());

    for (const route of geo.baseRoutes) {
      if (route.path.length < 2) continue;
      const matchSelected =
        !showNetwork &&
        hasSelected &&
        (lowerSelected.includes(String(route.id).toLowerCase()) ||
          lowerSelected.includes(String(route.code).toLowerCase()));

      if (!showNetwork && !matchSelected) continue;

      if (route.metro) {
        L.polyline(route.path, {
          color: route.color,
          weight: 6,
          opacity: 1,
          interactive: false,
        }).addTo(netGroup);
        L.polyline(route.path, {
          color: '#ffffff',
          weight: 2,
          dashArray: '8,6',
          opacity: 0.9,
          interactive: false,
        }).addTo(netGroup);
      } else {
        L.polyline(route.path, {
          color: route.color,
          weight: 4.5,
          opacity: 0.95,
          interactive: false,
        }).addTo(netGroup);
      }
      for (const stop of route.stops) {
        L.circleMarker(stop, {
          radius: route.metro ? 4 : 3,
          color: route.color,
          fillColor: '#ffffff',
          fillOpacity: 1,
          weight: 2,
          interactive: false,
        }).addTo(netGroup);
      }
      L.polyline(route.path, {
        color: 'transparent',
        weight: 10,
        interactive: true,
      })
        .bindTooltip(`${route.code} · ${route.name}`, { permanent: false, direction: 'center' })
        .addTo(netGroup);
    }

    return () => {
      netGroup.clearLayers();
      map.removeLayer(netGroup);
    };
  }, [geo, showNetwork, selectedRouteCodes]);

  // --- Mobility-only layers ---
  // Live GPS units
  useEffect(() => {
    if (surface !== 'mobility') return;
    const map = mapRef.current;
    if (!map) return;

    const gpsGroup = L.layerGroup().addTo(map);
    const units = liveUnits;

    if (units.length === 0) {
      map.removeLayer(gpsGroup);
      return;
    }

    for (const unit of units) {
      const stale = unit.stale || unit.age_sec > 60;
      const unitId = escapeHtml(unit.unit_id);
      const badgeHtml = `
        <div class="ucm-gps-badge ${stale ? 'ucm-gps-badge--stale' : ''}">
          <span>${unitId}</span>
          <span class="ucm-gps-status">${stale ? 'SIN SEÑAL' : 'EN VIVO'}</span>
        </div>
      `;
      const icon = L.divIcon({
        className: '',
        html: badgeHtml,
        iconSize: [80, 32],
        iconAnchor: [40, 16],
      });
      const marker = L.marker([unit.lat, unit.lon], { icon }).addTo(gpsGroup);
      const occ = unit.occupancy_aboard !== null && unit.occupancy_capacity !== null
        ? ` · ${unit.occupancy_aboard}/${unit.occupancy_capacity}`
        : '';
      marker.bindTooltip(
        `${unitId}${occ} · ${unit.speed_kmh.toFixed(1)} km/h · ±${unit.accuracy_m ?? '?'} m`,
        { permanent: false, direction: 'top' }
      );
    }

    return () => {
      gpsGroup.clearLayers();
      map.removeLayer(gpsGroup);
    };
  }, [surface, liveUnits]);

  // Consolidated routes (solo bajo demanda: Red activa o códigos seleccionados)
  useEffect(() => {
    if (surface !== 'mobility') return;
    const map = mapRef.current;
    if (!map) return;

    const routesGroup = L.layerGroup().addTo(map);
    const codes = selectedRouteCodes && selectedRouteCodes.length ? new Set(selectedRouteCodes) : null;

    const routesToDraw = (consolidatedRoutes ?? []).filter((route) => {
      if (showNetwork) return true;
      if (codes) return codes.has(route.route_code) || (route.ref ? codes.has(route.ref) : false);
      return false;
    });

    for (const route of routesToDraw) {
      let lines: LatLng[][] = [];
      if (route.geojson) {
        lines = geojsonToLatLngLines(route.geojson);
      }
      const mode = route.metadata?.mode || route.modo || '';
      const isAerial = mode === 'aerialway' || mode === 'light_rail';
      const color = isAerial ? '#8B5CF6' : route.color || route.metadata?.color || '#2563EB';
      for (const line of lines) {
        const pl = L.polyline(line, {
          color,
          weight: 4,
          opacity: 0.9,
          dashArray: isAerial ? '8,6' : undefined,
          interactive: false,
        }).addTo(routesGroup);
        pl.bindTooltip(`${route.route_code} · ${route.name}`, { permanent: false, direction: 'center' });
      }
      if (route.stops) {
        for (const stop of route.stops) {
          const lat = Number(stop.lat);
          const lng = Number(stop.lng);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          L.circleMarker([lat, lng], {
            radius: 3,
            color,
            fillColor: '#ffffff',
            fillOpacity: 1,
            weight: 1.5,
            interactive: false,
          }).addTo(routesGroup);
        }
      }
    }

    return () => {
      routesGroup.clearLayers();
      map.removeLayer(routesGroup);
    };
  }, [surface, consolidatedRoutes, showNetwork, selectedRouteCodes]);

  // Traffic (solo con Red activa; la red de tráfico no se dibuja por defecto)
  useEffect(() => {
    if (surface !== 'mobility' || !showNetwork) return;
    const map = mapRef.current;
    if (!map) return;

    const trafficGroup = L.layerGroup().addTo(map);
    const segments = traffic ?? [];

    for (const seg of segments) {
      if (seg.pts.length >= 2) {
        let color = '#16a34a';
        if (seg.level >= 0.8) color = '#dc2626';
        else if (seg.level >= 0.4) color = '#eab308';
        L.polyline(seg.pts, {
          color,
          weight: 5,
          opacity: 0.8,
          interactive: false,
        }).addTo(trafficGroup);
      }
    }

    return () => {
      trafficGroup.clearLayers();
      map.removeLayer(trafficGroup);
    };
  }, [surface, traffic, showNetwork]);

  // Incidents (marcadores puntuales, sin trazados)
  useEffect(() => {
    if (surface !== 'mobility') return;
    const map = mapRef.current;
    if (!map) return;

    const incidentsGroup = L.layerGroup().addTo(map);
    const incs = incidents ?? [];

    for (const inc of incs) {
      const icon = L.divIcon({
        className: '',
        html: '<div class="ucm-incident-icon">!</div>',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      const marker = L.marker([inc.lat, inc.lng], { icon }).addTo(incidentsGroup);
      marker.bindTooltip(inc.title, { permanent: false, direction: 'top' });
    }

    return () => {
      incidentsGroup.clearLayers();
      map.removeLayer(incidentsGroup);
    };
  }, [surface, incidents]);

  // Plan (cuando hay un plan activo)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const planGroup = L.layerGroup().addTo(map);
    const legs = plan?.legs ?? [];

    for (const leg of legs) {
      if (leg.pts.length >= 2) {
        const color = leg.color || (leg.type === 'ride' ? '#3b82f6' : '#16a34a');
        L.polyline(leg.pts, {
          color,
          weight: leg.type === 'ride' ? 5 : 3,
          opacity: 0.9,
          dashArray: leg.type === 'walk' ? '6,6' : undefined,
          interactive: false,
        }).addTo(planGroup);
      }
    }

    if (legs.length > 0 && !consultedRoute) {
      const allPts = legs.flatMap((l) => l.pts);
      if (allPts.length > 0) {
        const bounds = L.latLngBounds(allPts);
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
        }
      }
    }

    return () => {
      planGroup.clearLayers();
      map.removeLayer(planGroup);
    };
  }, [plan, consultedRoute]);

  // --- Kiosk-only layers ---
  // Fetch POIs (solo las categorías activadas)
  useEffect(() => {
    if (surface !== 'kiosk') {
      setPois([]);
      setPoisError(null);
      setPoisLoading(false);
      return;
    }

    let alive = true;

    if (enabledPoiKinds.length === 0) {
      setPois([]);
      setPoisError(null);
      setPoisLoading(false);
      return () => {
        alive = false;
      };
    }

    setPoisLoading(true);
    setPoisError(null);

    fetchPois({ kinds: enabledPoiKinds, lat: center[0], lng: center[1], radius_m: 4000, limit: 400 })
      .then((data) => {
        if (alive) {
          setPois(data);
          setPoisLoading(false);
        }
      })
      .catch((err) => {
        if (alive) {
          setPoisError(err?.message ?? 'Error cargando POIs');
          setPoisLoading(false);
        }
      });

    return () => {
      alive = false;
    };
  }, [surface, center[0], center[1], poiKindsKey]);

  // Render POIs on map (kiosk)
  useEffect(() => {
    if (surface !== 'kiosk') return;
    const map = mapRef.current;
    if (!map) return;

    const poisGroup = L.layerGroup().addTo(map);

    for (const poi of pois) {
      L.circleMarker([poi.lat, poi.lng], {
        radius: 6,
        color: poiColor(poi.kind),
        fillColor: poiColor(poi.kind),
        fillOpacity: 0.9,
        weight: 1,
        interactive: true,
      })
        .bindTooltip(`${poi.nombre} (${poi.kind})`, { permanent: false, direction: 'top' })
        .addTo(poisGroup);
    }

    return () => {
      poisGroup.clearLayers();
      map.removeLayer(poisGroup);
    };
  }, [surface, pois]);

  // Pin, userLocation, originPoint, destinationPoint markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const markersGroup = L.layerGroup().addTo(map);

    if (pin && Number.isFinite(pin[0]) && Number.isFinite(pin[1])) {
      L.circleMarker(pin, {
        radius: 8,
        color: '#dc2626',
        fillColor: '#ef4444',
        fillOpacity: 1,
        weight: 2,
      }).bindTooltip('Pin', { permanent: false }).addTo(markersGroup);
    }

    if (userLocation && Number.isFinite(userLocation[0]) && Number.isFinite(userLocation[1])) {
      L.circleMarker(userLocation, {
        radius: 8,
        color: '#2563eb',
        fillColor: '#3b82f6',
        fillOpacity: 1,
        weight: 2,
      }).bindTooltip('Mi ubicación', { permanent: false }).addTo(markersGroup);
    }

    if (originPoint && Number.isFinite(originPoint.lat) && Number.isFinite(originPoint.lng)) {
      L.circleMarker([originPoint.lat, originPoint.lng], {
        radius: 8,
        color: '#059669',
        fillColor: '#10b981',
        fillOpacity: 1,
        weight: 2,
      }).bindTooltip(originPoint.label || 'Origen', { permanent: false }).addTo(markersGroup);
    }

    if (destinationPoint && Number.isFinite(destinationPoint.lat) && Number.isFinite(destinationPoint.lng)) {
      L.circleMarker([destinationPoint.lat, destinationPoint.lng], {
        radius: 8,
        color: '#d97706',
        fillColor: '#f59e0b',
        fillOpacity: 1,
        weight: 2,
      }).bindTooltip(destinationPoint.label || 'Destino', { permanent: false }).addTo(markersGroup);
    }

    return () => {
      markersGroup.clearLayers();
      map.removeLayer(markersGroup);
    };
  }, [pin, userLocation, originPoint, destinationPoint]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const route = consultedRoute;

    if (!route) {
      return;
    }

    const routeGroup = L.layerGroup().addTo(map);

    let lines: LatLng[][] = [];
    if (route.geojson) {
      lines = geojsonToLatLngLines(route.geojson);
    } else if ('segment' in route && route.segment?.coords) {
      lines = [route.segment.coords as LatLng[]];
    }

    const mode = (route as ConsolidatedRoute).metadata?.mode || (route as ConsolidatedRoute).modo;
    const isAerialOrRail = mode === 'aerialway' || mode === 'light_rail';
    const routeColor = isAerialOrRail ? '#8B5CF6' : (route.color || '#dc2626');
    const dashArray = isAerialOrRail ? '8,6' : undefined;

    for (const line of lines) {
      L.polyline(line, {
        color: routeColor,
        weight: 5,
        opacity: 0.95,
        dashArray,
        interactive: false,
      }).addTo(routeGroup);
    }

    const stops = 'stops' in route ? route.stops : undefined;
    if (stops) {
      for (const stop of stops) {
        const ll: LatLng = Array.isArray(stop)
          ? (stop as unknown as LatLng)
          : [Number(stop.lat), Number(stop.lng)];
        if (!Number.isFinite(ll[0]) || !Number.isFinite(ll[1])) continue;
        L.circleMarker(ll, {
          radius: 4,
          color: routeColor,
          fillColor: '#ffffff',
          fillOpacity: 1,
          weight: 2,
          interactive: false,
        }).addTo(routeGroup);
      }
    }

    if (lines.length > 0) {
      L.polyline(lines[0], {
        color: 'transparent',
        weight: 14,
        interactive: true,
      })
        .bindTooltip(`${route.route_code ?? route.ref ?? ''} · ${route.name}`, { permanent: false, direction: 'center' })
        .addTo(routeGroup);

      const bounds = L.latLngBounds(lines.flat());
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
      }
    }

    return () => {
      routeGroup.clearLayers();
      map.removeLayer(routeGroup);
    };
  }, [consultedRoute]);

  // --- Custom markers effect ---
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !customMarkers || !Array.isArray(customMarkers)) return;

    const customGroup = L.layerGroup().addTo(map);

    for (const m of customMarkers) {
      if (!m || !Number.isFinite(m.lat) || !Number.isFinite(m.lng)) continue;
      const marker = L.circleMarker([m.lat, m.lng], {
        radius: m.radius ?? 7,
        color: m.color || '#2563eb',
        fillColor: m.color || '#3b82f6',
        fillOpacity: 0.9,
        weight: 2,
        interactive: true,
      });
      if (m.label) {
        marker.bindTooltip(m.label, { permanent: false, direction: 'top' });
      }
      if (typeof m.onClick === 'function') {
        marker.on('click', () => {
          m.onClick?.();
        });
      }
      marker.addTo(customGroup);
    }

    return () => {
      customGroup.clearLayers();
      map.removeLayer(customGroup);
    };
  }, [customMarkers]);
  const togglePoiCategory = (id: string) => {
    setEnabledPoiCategories((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };
  const clearPoiCategories = () => {
    setEnabledPoiCategories([]);
    setPoiTextFilter('');
  };
  const filteredCategories = POI_CATEGORIES.filter((c) => {
    const q = poiTextFilter.trim().toLowerCase();
    return !q || c.label.toLowerCase().includes(q);
  });

  // --- Styles (scoped) ---
  const styles = useMemo(() => `
    .ucm-map {
      position: relative;
      width: 100%;
      border-radius: 8px;
      overflow: hidden;
      background: #f8fafc;
      font-family: system-ui, -apple-system, sans-serif;
      isolation: isolate;
      z-index: 0;
    }
    .ucm-map .leaflet-container {
      font: inherit;
    }
    .ucm-chip {
      display: inline-flex;
      align-items: center;
      padding: 4px 10px;
      font-size: 12px;
      font-weight: 500;
      border-radius: 999px;
      background: #f1f5f9;
      color: #334155;
      border: 1px solid #e2e8f0;
      white-space: nowrap;
    }
    .ucm-chip--nodata {
      background: #fef2f2;
      color: #dc2626;
      border-color: #fecaca;
    }
    .ucm-chip--alert {
      background: #fffbeb;
      color: #b45309;
      border-color: #fde68a;
    }
    .ucm-overlay {
      position: absolute;
      pointer-events: none;
      z-index: 1000;
    }
    .ucm-overlay > * {
      pointer-events: auto;
    }
    .ucm-overlay-top { top: 8px; left: 8px; right: 8px; display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-start; align-items: flex-start; }
    .ucm-overlay-bottom { bottom: 8px; left: 8px; right: 8px; display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-start; align-items: flex-start; }
    .ucm-overlay-left { top: 8px; bottom: 8px; left: 8px; display: flex; flex-direction: column; gap: 6px; }
    .ucm-gps-badge {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      padding: 2px 6px;
      background: #1e293b;
      color: #fff;
      border-radius: 4px;
      font-size: 10px;
      line-height: 1.2;
      font-weight: 600;
      white-space: nowrap;
    }
    .ucm-gps-badge--stale { background: #dc2626; }
    .ucm-gps-status { font-size: 9px; opacity: 0.9; }
    .ucm-incident-icon {
      width: 20px; height: 20px;
      background: #dc2626;
      color: #fff;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: bold;
      font-size: 12px;
      box-shadow: 0 2px 4px rgba(0,0,0,0.3);
    }
    .ucm-btn {
      min-height: 36px;
      padding: 6px 14px;
      font-size: 13px;
      font-weight: 600;
      border-radius: 8px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      color: #1e293b;
      cursor: pointer;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
    }
    .ucm-btn[aria-pressed="true"] {
      background: #2563eb;
      border-color: #2563eb;
      color: #ffffff;
    }
    .ucm-poi-search-wrap {
      position: relative;
    }
    .ucm-poi-panel {
      display: flex;
      flex-direction: column;
      gap: 8px;
      position: absolute;
      top: calc(100% + 6px);
      left: 0;
      z-index: 1010;
      width: min(320px, calc(100vw - 24px));
      max-height: min(320px, 55vh);
      padding: 10px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.14);
      box-sizing: border-box;
    }
    .ucm-poi-panel-head {
      display: flex;
      gap: 8px;
      align-items: center;
    }
    .ucm-poi-search-input {
      flex: 1;
      min-width: 0;
      height: 36px;
      padding: 6px 10px;
      font-size: 13px;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      color: #1e293b;
      background: #f8fafc;
      box-sizing: border-box;
    }
    .ucm-poi-toggle-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      overflow-y: auto;
      padding-right: 2px;
    }
    .ucm-poi-toggle {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 8px 10px;
      font-size: 13px;
      font-weight: 500;
      text-align: left;
      color: #334155;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      cursor: pointer;
      box-sizing: border-box;
    }
    .ucm-poi-toggle[aria-pressed="true"] {
      background: #eff6ff;
      border-color: #93c5fd;
      color: #1d4ed8;
    }
    .ucm-poi-toggle-label {
      flex: 1;
      min-width: 0;
    }
    .ucm-poi-legend-dot {
      width: 10px; height: 10px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .ucm-map[data-theme=dark] {
      background: #0f172a;
    }
    .ucm-map[data-theme=dark] .ucm-btn {
      background: #1e293b;
      color: #e2e8f0;
      border-color: #334155;
    }
    .ucm-map[data-theme=dark] .ucm-poi-panel {
      background: #1e293b;
      color: #e2e8f0;
      border-color: #334155;
    }
    .ucm-map[data-theme=dark] .ucm-poi-toggle {
      background: #334155;
      color: #e2e8f0;
      border-color: #475569;
    }
    .ucm-map[data-theme=dark] .ucm-chip {
      background: #1e293b;
      color: #e2e8f0;
      border-color: #334155;
    }
    @media (max-width: 480px) {
      .ucm-chip, .ucm-btn { padding: 4px 8px; font-size: 11px; }
      .ucm-map[data-surface=kiosk] .ucm-btn, .ucm-map[data-surface=kiosk] .ucm-poi-toggle { min-height: 44px; }
    }
  `, []);
  const kioskStyles = useMemo(() => `
    .ucm-map[data-surface="kiosk"] .leaflet-control-zoom a {
      width: 44px !important;
      height: 44px !important;
      line-height: 44px !important;
      font-size: 20px !important;
    }
    .ucm-map[data-surface="kiosk"] .ucm-btn,
    .ucm-map[data-surface="kiosk"] .ucm-poi-toggle {
      min-height: 44px;
    }
  `, []);

  const heightStyle = typeof height === 'number' ? `${height}px` : String(height);

  return (
    <div className="ucm-map" data-surface={surface} data-theme={theme} style={{ height: heightStyle }}>
      <style dangerouslySetInnerHTML={{ __html: styles }} />
      {surface === 'kiosk' && <style dangerouslySetInnerHTML={{ __html: kioskStyles }} />}
      <div ref={elRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Overlays */}
      <div className="ucm-overlay ucm-overlay-top">
      {surface === 'mobility' && showNetworkProp === undefined && (
          <button
            type="button"
            className="ucm-btn"
            aria-pressed={showNetwork}
            onClick={() => setShowNetworkState((v: boolean) => !v)}
          >
            Red
          </button>
        )}
        {surface === 'kiosk' && (
          <>
            <div className="ucm-poi-search-wrap">
              <button
                type="button"
                className="ucm-btn"
                aria-pressed={poiSearchOpen}
                onClick={() => setPoiSearchOpen((v) => !v)}
              >
                {poiSearchOpen ? 'Cerrar búsqueda' : 'Buscar sitios'}
              </button>
              {poiSearchOpen && (
                <div className="ucm-poi-panel">
                  <div className="ucm-poi-panel-head">
                    <input
                      type="text"
                      className="ucm-poi-search-input"
                      placeholder="Filtrar categorías…"
                      aria-label="Filtrar categorías"
                      value={poiTextFilter}
                      onChange={(e) => setPoiTextFilter(e.target.value)}
                    />
                    <button type="button" className="ucm-btn" onClick={clearPoiCategories}>
                      Limpiar
                    </button>
                  </div>
                  <div className="ucm-poi-toggle-list">
                    {filteredCategories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        className="ucm-poi-toggle"
                        aria-pressed={enabledPoiCategories.includes(cat.id)}
                        onClick={() => togglePoiCategory(cat.id)}
                      >
                        <span className="ucm-poi-legend-dot" style={{ background: poiColor(cat.kinds[0]) }} />
                        <span className="ucm-poi-toggle-label">{cat.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {/* Metro status */}
            {metroStatus?.estado ? chip(`Metro: ${metroStatus.estado}`) : noDataChip('Metro')}
            {/* Metrobús status */}
            {metrobusStatus?.estado ? chip(`Metrobús: ${metrobusStatus.estado}`) : noDataChip('Metrobús')}
            {/* Alerts */}
            {(() => {
              const matches = (verifiedAlerts ?? []).filter(
                (a) => !consultedRoute?.route_code || a.route_code === consultedRoute.route_code
              );
              if (matches.length === 0) return noDataChip('Alertas');
              return <>{matches.map((a) => <span key={a.id} className="ucm-chip ucm-chip--alert">{`Alerta: ${a.title}`}</span>)}</>;
            })()}
          </>
        )}
        {surface === 'mobility' && liveUnits.length === 0 && !gpsLoading && noDataChip('GPS')}
        {surface === 'mobility' && consolidatedRoutes && consolidatedRoutes.length === 0 && noDataChip('Rutas')}
        {surface === 'mobility' && traffic && traffic.length === 0 && noDataChip('Tráfico')}
        {surface === 'mobility' && incidents && incidents.length === 0 && noDataChip('Incidentes')}
        {surface === 'mobility' && plan && plan.legs.length === 0 && noDataChip('Plan')}
      </div>

      <div className="ucm-overlay ucm-overlay-bottom">
        {surface === 'kiosk' && (
          <>
            {poisError && chip('POIs: error', 'ucm-chip--nodata')}
            {!poisError && enabledPoiCategories.length > 0 && (
              poisLoading ? chip('Sitios: cargando…') : chip(`Sitios: ${pois.length}`)
            )}
            {gpsLoading ? chip('GPS: cargando…') : (kioskLiveUnits.length === 0 ? noDataChip('GPS') : null)}
          </>
        )}
        {surface === 'mobility' && liveUnits.length > 0 && (
          <span className="ucm-chip">Flota: {liveUnits.length} unidades</span>
        )}
      </div>

      <div className="ucm-overlay ucm-overlay-left" aria-hidden="true">
        {surface === 'kiosk' && geo === null && noDataChip('Datos base')}
      </div>
    </div>
  );
}

export default UnifiedCaracasMap;
