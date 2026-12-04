import { useEffect, useMemo, useRef, useState } from 'react';
import type { Destination, Lang, NearbyPlace } from '../data/types';
import { CURRENT_TOTEM, NETWORK_TOTEMS } from '../data/totems';
import { getDestination } from '../data/destinations';
import { fetchMapData, fetchRoutePoints, fetchMetro, fetchPois, type MapData, type MetroData, type Poi } from '../lib/api';
import { project, MAP_WIDTH, MAP_HEIGHT, geojsonLinesToSvgPaths } from '../lib/map';
import { getI18n, pick } from '../data/i18n';
import { useLiveGps, fetchNearestRoutes, type NearestRouteMatch } from '../../../shared/geo';

interface Props {
  destination: Destination;
  lang: Lang;
  routeMode: 'bus' | 'walk' | 'drive';
  desdeId?: string;
  place?: NearbyPlace | null;
  places?: NearbyPlace[];
  eventos?: EventMarker[];
  soloLugares?: boolean;
  onSetRouteMode: (mode: 'bus' | 'walk' | 'drive') => void;
  onPlaceClick?: (place: NearbyPlace) => void;
  onEventClick?: (eventId: string) => void;
}

export interface EventMarker {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

function streetColor(clase: string): string {
  if (clase === 'motorway' || clase === 'trunk') return 'var(--map-highway, #475569)';
  if (clase === 'primary') return 'var(--map-road, #64748b)';
  if (clase === 'secondary') return 'var(--map-road, #64748b)';
  return 'rgba(148,163,184,0.45)';
}
function streetWidth(clase: string): number {
  if (clase === 'motorway' || clase === 'trunk') return 2.2;
  if (clase === 'primary') return 1.7;
  if (clase === 'secondary') return 1.2;
  return 0.8;
}

function pathFromPoints(pts: readonly {lat:number;lng:number}[]): string {
  if (pts.length < 2) return '';
  return pts.map((p, i) => {
    const pr = project(p);
    return `${i === 0 ? 'M' : 'L'} ${pr.x},${pr.y}`;
  }).join(' ');
}

function distM(a: {lat:number;lng:number}, b: {lat:number;lng:number}) {
  const dx = (a.lng-b.lng) * 111320 * Math.cos(((a.lat+b.lat)/2)*Math.PI/180);
  const dy = (a.lat-b.lat) * 110540;
  return Math.hypot(dx,dy);
}

type FiltroMapa = 'ruta' | 'paradas' | 'metro' | 'bancos' | 'salud' | 'comida' | 'comercios' | 'servicios' | 'ocio' | 'publico';
const CATS_POI: Record<string, FiltroMapa> = {
  bank: 'bancos', atm: 'bancos',
  hospital: 'salud', clinic: 'salud', pharmacy: 'salud',
  restaurant: 'comida', fast_food: 'comida', cafe: 'comida', bar: 'comida', bakery: 'comida',
  supermarket: 'comercios', mall: 'comercios', hardware: 'comercios', car_parts: 'comercios',
  fuel: 'servicios', parking: 'servicios', post_office: 'servicios', hotel: 'servicios',
  park: 'ocio', museum: 'ocio', attraction: 'ocio',
  school: 'publico', university: 'publico', government: 'publico', police: 'publico', fire_station: 'publico', subway_entrance: 'publico', station: 'publico', bus_station: 'publico', bus_stop: 'publico',
};
function catDePoi(kind: string): FiltroMapa { return CATS_POI[kind] || 'publico'; }
const KINDS_POR_CAT: Record<FiltroMapa, string[]> = {
  ruta: [], paradas: [], metro: [],
  bancos: ['bank','atm'],
  salud: ['hospital','clinic','pharmacy'],
  comida: ['restaurant','fast_food','cafe','bar','bakery'],
  comercios: ['supermarket','mall','hardware','car_parts'],
  servicios: ['fuel','parking','post_office','hotel'],
  ocio: ['park','museum','attraction'],
  publico: ['school','university','government','police','fire_station','subway_entrance','station','bus_station','bus_stop'],
};

export function MapCaracas({ destination, lang, routeMode, desdeId, place, places = [], eventos = [], soloLugares = false, onSetRouteMode, onPlaceClick, onEventClick }: Props) {
  const [mapData, setMapData] = useState<MapData | null>(null);
  const [metro, setMetro] = useState<MetroData | null>(null);
  const [pois, setPois] = useState<Poi[]>([]);
  const [route, setRoute] = useState<{lat:number;lng:number}[]>([]);
  const [nearestMatch, setNearestMatch] = useState<NearestRouteMatch | null>(null);
  const { liveUnits } = useLiveGps({ enabled: true, intervalMs: 5000 });
  const [isDay, setIsDay] = useState(() => typeof document !== 'undefined' && document.body.classList.contains('theme-day'));

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const observer = new MutationObserver(() => {
      setIsDay(document.body.classList.contains('theme-day'));
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  const [filtros, setFiltros] = useState({
    ruta: true, paradas: false, metro: true,
    bancos: false, salud: false, comida: false, comercios: false, servicios: false, ocio: false, publico: false,
  });
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [modoMinimalista, setModoMinimalista] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState<{x:number;y:number;px:number;py:number}|null>(null);
  // Un clic que empieza como arrastre del mapa no debe abrir la ficha.
  const arrastroRef = useRef(false);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; zoom: number; pan: { x: number; y: number }; mid: { x: number; y: number } } | null>(null);
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  zoomRef.current = zoom;
  panRef.current = pan;
  const t = getI18n(lang);

  // Toggle filtros when modoMinimalista changes
  useEffect(() => {
    if (modoMinimalista) {
      setFiltros({ ruta: true, paradas: false, metro: true, bancos: false, salud: false, comida: false, comercios: false, servicios: false, ocio: false, publico: false });
    } else {
      setFiltros({ ruta: true, paradas: true, metro: true, bancos: true, salud: true, comida: true, comercios: true, servicios: true, ocio: true, publico: true });
    }
  }, [modoMinimalista]);

  useEffect(() => { let on = true; fetchMapData().then(d => { if (on) setMapData(d); }).catch(() => {}); return () => { on = false; }; }, []);
  useEffect(() => { let on = true; fetchMetro().then(d => { if (on) setMetro(d); }).catch(() => {}); return () => { on = false; }; }, []);
  useEffect(() => {
    let on = true;
    const cats: FiltroMapa[] = ['bancos', 'salud', 'comida', 'comercios', 'servicios', 'ocio', 'publico'];
    const kinds = cats.filter((c) => filtros[c]).flatMap((c) => KINDS_POR_CAT[c]);
    if (!kinds.length) { setPois([]); return () => { on = false; }; }
    const origenDest = desdeId ? getDestination(desdeId) : null;
    const oLat = origenDest ? origenDest.lat : CURRENT_TOTEM.lat;
    const oLng = origenDest ? origenDest.lng : CURRENT_TOTEM.lng;
    const centerLat = (oLat + destination.lat) / 2;
    const centerLng = (oLng + destination.lng) / 2;
    const radius = Math.max(1200, Math.min(6000, Math.round(distM({ lat: oLat, lng: oLng }, { lat: destination.lat, lng: destination.lng }) * 0.75 + 900)));
    fetchPois({ kinds, lat: centerLat, lng: centerLng, radius_m: radius, limit: 350 }).then(r => { if (on) setPois(r.pois || []); }).catch(() => {});
    return () => { on = false; };
  }, [filtros, destination.lat, destination.lng, desdeId]);
  useEffect(() => {
    let on = true; setRoute([]);
    // Si Laura marcó un lugar cercano, intenta la ruta directa y hace fallback a la zona más cercana.
    const destinoRuta = place ? `${place.lat},${place.lng}` : destination.id;
    // BUG-04: No trazar ruta degenerada cuando origen=destino (sin place, distancia < 25m)
    const origenDestCalc = desdeId ? getDestination(desdeId) : null;
    const oLatCalc = origenDestCalc ? origenDestCalc.lat : CURRENT_TOTEM.lat;
    const oLngCalc = origenDestCalc ? origenDestCalc.lng : CURRENT_TOTEM.lng;
    const originCalc = { lat: oLatCalc, lng: oLngCalc };
    const destCalc = place
      ? { lat: place.lat, lng: place.lng }
      : { lat: destination.lat, lng: destination.lng };
    if (!place && distM(originCalc, destCalc) < 25) {
      if (on) setRoute([]);
      return () => { on = false; };
    }
    fetchRoutePoints(destinoRuta, routeMode, desdeId).then(async (pts) => {
      if (pts.length > 1) {
        if (on) setRoute(pts);
        return;
      }
      if (place) {
        const fallbackPts = await fetchRoutePoints(destination.id, routeMode, desdeId).catch(() => []);
        if (on && fallbackPts.length > 1) setRoute(fallbackPts);
      }
    }).catch(() => {});
    return () => { on = false; };
  }, [destination.id, routeMode, desdeId, place?.lat, place?.lng]);

  const strokeColor = isDay
    ? (routeMode === 'bus' ? '#0052CC' : routeMode === 'drive' ? '#d97706' : '#031844')
    : (routeMode === 'bus' ? '#0073FF' : routeMode === 'drive' ? '#f59e0b' : '#3b9eff');
  const origenDest = desdeId ? getDestination(desdeId) : null;
  const origin = origenDest
    ? { lat: origenDest.lat, lng: origenDest.lng }
    : { lat: CURRENT_TOTEM.lat, lng: CURRENT_TOTEM.lng };
  const origenLabel = origenDest ? pick(origenDest.name, lang) : (lang === 'es' ? 'TÚ ESTÁS AQUÍ' : 'YOU ARE HERE');
  const dest = place
    ? { lat: place.lat, lng: place.lng }
    : { lat: destination.lat, lng: destination.lng };
  const destNombre = place ? place.name : pick(destination.name, lang);
  const sameOriginDest = !place && distM(origin, dest) < 25;

  useEffect(() => {
    let on = true;
    // BUG-04: No buscar rutas cuando origen=destino (sin place, distancia < 25m)
    if (!place && distM(origin, dest) < 25) {
      if (on) setNearestMatch(null);
      return () => { on = false; };
    }
    fetchNearestRoutes(dest.lat, dest.lng, origin.lat, origin.lng, 3).then(res => {
      if (on) setNearestMatch(res?.matches?.[0] ?? null);
    }).catch(() => {
      if (on) setNearestMatch(null);
    });
    return () => { on = false; };
  }, [dest.lat, dest.lng, origin.lat, origin.lng]);

  const geojsonPaths = useMemo(() => {
    return geojsonLinesToSvgPaths((destination as any).geojson ?? nearestMatch?.geojson);
  }, [destination, nearestMatch]);

  const walkPath = useMemo(() => {
    if (nearestMatch?.walk_leg?.needed && nearestMatch.walk_leg.steps && nearestMatch.walk_leg.steps.length > 1) {
      return pathFromPoints(nearestMatch.walk_leg.steps);
    }
    return '';
  }, [nearestMatch]);
  // Todos los resultados verificados de Laura quedan marcados, no sólo el
  // primero. Hasta 24 para cubrir las búsquedas con "más/todos" sin recargar el SVG.
  const marcadores = useMemo(() => {
    const seen = new Set<string>();
    const out: NearbyPlace[] = [];
    const fuente = places.length ? places : place ? [place] : [];
    for (const p of fuente) {
      const key = p.id || `${(p.name || '').trim().toLowerCase()}|${Number(p.lat).toFixed(4)}|${Number(p.lng).toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(p);
      if (out.length >= 24) break;
    }
    return out;
  }, [places, place]);

  // Deduplica eventos por id y separa ligeramente los que caen casi en el mismo punto.
  const eventosRender = useMemo(() => {
    const seen = new Set<string>();
    const out: { ev: EventMarker; ox: number; oy: number }[] = [];
    for (const ev of eventos) {
      if (seen.has(ev.id)) continue;
      seen.add(ev.id);
      const colisiona = out.some(({ ev: otro }) => Math.abs(otro.lat - ev.lat) < 0.0002 && Math.abs(otro.lng - ev.lng) < 0.0002);
      let ox = 0;
      let oy = 0;
      if (colisiona) {
        const ang = (out.length % 6) * (Math.PI / 3);
        const r = 4 / Math.max(1, zoom);
        ox = Math.cos(ang) * r;
        oy = Math.sin(ang) * r;
      }
      out.push({ ev, ox, oy });
    }
    return out;
  }, [eventos, zoom]);

  const streetPaths = useMemo(() => {
    if (!mapData) return [];
    // Render major streets; limit for performance
    const major = ['motorway','trunk','primary','secondary'];
    const minor = ['tertiary'];
    const out: {d:string; clase:string}[] = [];
    for (const c of mapData.calles) {
      if (!major.includes(c.clase) && !minor.includes(c.clase)) continue;
      if (c.puntos.length < 2) continue;
      const d = c.puntos.map((p,i) => { const pr = project({lat:p[0],lng:p[1]}); return `${i===0?'M':'L'} ${pr.x},${pr.y}`; }).join(' ');
      if (d) out.push({ d, clase: c.clase });
    }
    return out;
  }, [mapData]);

  const nearbyStops = useMemo(() => {
    if (!mapData) return [];
    // stops near route or near origin/dest
    const pts = route.length > 1 ? route : [origin, dest];
    const seen = new Set<string>();
    const out: {x:number;y:number;nombre:string}[] = [];
    for (const s of mapData.paradas) {
      const sp = { lat: s.lat, lng: s.lng };
      let near = false;
      for (let i=0; i<pts.length; i+=Math.max(1, Math.floor(pts.length/20))) {
        if (distM(sp, pts[i]) < 350) { near = true; break; }
      }
      if (!near && distM(sp, origin) > 500 && distM(sp, dest) > 500) continue;
      const key = s.nombre.toLowerCase().trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const pr = project(sp);
      if (pr.x < -10 || pr.x > MAP_WIDTH+10 || pr.y < -10 || pr.y > MAP_HEIGHT+10) continue;
      out.push({ x: pr.x, y: pr.y, nombre: s.nombre });
      if (out.length >= 18) break;
    }
    return out;
  }, [mapData, route, destination.id, desdeId]);

  const metroLines = useMemo(() => {
    if (!metro?.lineas) return [] as { linea: string; color: string; d: string; estaciones: { x: number; y: number; nombre: string; transferencia: boolean }[] }[];
    const colors: Record<string, string> = { '1': '#f97316', '2': '#0073FF', '3': '#3b9eff', '4': '#e11d48', '5': '#a855f7', '6': '#60a5fa', '7': '#eab308' };
    return metro.lineas.map((l) => {
      const pts = l.estaciones.filter((e) => typeof e.lat === 'number' && typeof e.lng === 'number');
      const estaciones = pts.map((e) => {
        const pr = project({ lat: e.lat as number, lng: e.lng as number });
        return { x: pr.x, y: pr.y, nombre: e.nombre, transferencia: !!e.transferencia };
      });
      const d = pts.map((e, i) => {
        const pr = project({ lat: e.lat as number, lng: e.lng as number });
        return `${i === 0 ? 'M' : 'L'} ${pr.x},${pr.y}`;
      }).join(' ');
      return { linea: l.linea, color: colors[l.linea] || '#94a3b8', d, estaciones };
    }).filter((l) => l.d);
  }, [metro]);

  const visiblePois = useMemo(() => {
    if (!pois.length) return [] as (Poi & { x: number; y: number; color: string })[];
    const color: Record<string, string> = {
      pharmacy: '#3b9eff', hospital: '#ef4444', clinic: '#f87171', restaurant: '#f59e0b', fast_food: '#fb923c', cafe: '#a78bfa', bar: '#e879f9', bakery: '#fbbf24',
      bank: '#60a5fa', atm: '#38bdf8', post_office: '#94a3b8', fuel: '#f97316', parking: '#64748b', supermarket: '#93c5fd', hardware: '#a3a3a3', car_parts: '#78716c',
      mall: '#f472b6', hotel: '#c084fc', school: '#facc15', university: '#fde047', government: '#93c5fd', police: '#3b82f6', fire_station: '#dc2626', park: '#60a5fa',
      museum: '#c4b5fd', attraction: '#fda4af', subway_entrance: '#0073FF', station: '#3b9eff', bus_station: '#3b9eff', bus_stop: '#7dd3fc',
    };
    const pts = route.length > 1 ? route : [origin, dest];
    const maxDist = zoom >= 2.2 ? 1200 : 650;
    const out: (Poi & { x: number; y: number; color: string })[] = [];
    const seen = new Set<string>();
    for (const p of pois) {
      if (!filtros[catDePoi(p.kind)]) continue;
      const lat = Number(p.lat), lng = Number(p.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      let near = distM({ lat, lng }, origin) < maxDist || distM({ lat, lng }, dest) < maxDist;
      if (!near) {
        for (let i = 0; i < pts.length; i += Math.max(1, Math.floor(pts.length / 18))) {
          if (distM({ lat, lng }, pts[i]) < maxDist) { near = true; break; }
        }
      }
      if (!near) continue;
      const k = `${p.kind}|${p.nombre}|${Math.round(lat*1e4)}|${Math.round(lng*1e4)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const pr = project({ lat, lng });
      if (pr.x < -20 || pr.x > MAP_WIDTH + 20 || pr.y < -20 || pr.y > MAP_HEIGHT + 20) continue;
      out.push({ ...p, x: pr.x, y: pr.y, color: color[p.kind] || '#94a3b8' });
      if (out.length >= 180) break;
    }
    return out;
  }, [pois, route, origin.lat, origin.lng, dest.lat, dest.lng, zoom, filtros]);

  const routePath = useMemo(() => pathFromPoints(route), [route]);

  const o = project(origin);
  const d = project(dest);

  // label collision avoidance simple offsets
  const destLabelY = d.y < 30 ? d.y + 22 : d.y - 14;
  const originLabelY = o.y < 30 ? o.y + 22 : o.y - 14;

  const streetLabels = useMemo(() => {
    if (!mapData || zoom < 1.8) return [] as { id: string; d: string; name: string; clase: string }[];
    const allow = zoom >= 2.6 ? ['motorway','trunk','primary','secondary','tertiary'] : ['motorway','trunk','primary','secondary'];
    const seen = new Set<string>();
    const out: { id: string; d: string; name: string; clase: string }[] = [];
    for (const c of mapData.calles) {
      if (!c.nombre || !allow.includes(c.clase) || c.puntos.length < 2) continue;
      const key = c.nombre.toLowerCase().trim();
      if (seen.has(key)) continue;
      const pts = c.puntos.map((p) => project({ lat: p[0], lng: p[1] }));
      const mid = pts[Math.floor(pts.length / 2)];
      const inViewX = (mid.x - pan.x) * zoom;
      const inViewY = (mid.y - pan.y) * zoom;
      if (inViewX < -20 || inViewX > MAP_WIDTH + 20 || inViewY < -20 || inViewY > MAP_HEIGHT + 20) continue;
      // Evitar etiquetas en calles muy cortas (ruido visual).
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      if (len < 18) continue;
      // Mantener texto legible (no invertido).
      const ordered = pts[0].x > pts[pts.length - 1].x ? [...pts].reverse() : pts;
      const d = ordered.map((pr, i) => `${i === 0 ? 'M' : 'L'} ${pr.x},${pr.y}`).join(' ');
      if (!d) continue;
      seen.add(key);
      out.push({ id: `sl-${out.length}-${key.replace(/[^a-z0-9]+/g, '-').slice(0, 24)}`, d, name: c.nombre, clase: c.clase });
      if (out.length >= 36) break;
    }
    return out;
  }, [mapData, zoom, pan]);

  const viewW = MAP_WIDTH / zoom;
  const viewH = MAP_HEIGHT / zoom;
  const minX = Math.max(0, Math.min(MAP_WIDTH - viewW, -pan.x));
  const minY = Math.max(0, Math.min(MAP_HEIGHT - viewH, -pan.y));
  const viewBox = `${minX} ${minY} ${viewW} ${viewH}`;

  const clampPan = (nx: number, ny: number, z = zoom) => {
    const vw = MAP_WIDTH / z; const vh = MAP_HEIGHT / z;
    const cx = Math.max(-(MAP_WIDTH - vw), Math.min(0, nx));
    const cy = Math.max(-(MAP_HEIGHT - vh), Math.min(0, ny));
    return { x: cx, y: cy };
  };
  const zoomBy = (delta: number) => {
    setZoom((prev) => {
      const next = Math.max(1, Math.min(4, Math.round((prev + delta) * 100) / 100));
      const ratio = next / prev;
      const cx = MAP_WIDTH/2; const cy = MAP_HEIGHT/2;
      setPan((p) => clampPan(cx - (cx - p.x) * ratio, cy - (cy - p.y) * ratio, next));
      return next;
    });
  };

  return (
    <div className="glass-panel p-2 sm:p-2.5 overflow-hidden" data-voice-action="mapa">
      <div className="flex items-center justify-between mb-1.5 px-1 gap-2">
        <span className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5">
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" /><path d="M9 3v15M15 6v15" />
          </svg>
          <span>{t.mapTitle}</span>
        </span>
        <div className="flex rounded-lg overflow-hidden border text-[10px] font-bold shrink-0" style={{ borderColor: 'var(--border-subtle)' }}>
          <button type="button" onClick={() => onSetRouteMode('bus')} className="px-2 py-1 cursor-pointer transition-colors" style={{ background: routeMode === 'bus' ? '#0369a1' : 'rgba(15,23,42,0.92)', color: routeMode === 'bus' ? '#ffffff' : '#f8fafc' }}>{t.modeBus}</button>
          <button type="button" onClick={() => onSetRouteMode('walk')} className="px-2 py-1 cursor-pointer transition-colors" style={{ background: routeMode === 'walk' ? '#047857' : 'rgba(15,23,42,0.92)', color: routeMode === 'walk' ? '#ffffff' : '#f8fafc' }}>{t.modeWalk}</button>
        </div>
      </div>

      <div className="relative rounded-xl overflow-hidden border" style={{ background: 'var(--map-bg, #0b1220)', borderColor: 'var(--border-subtle)' }}>
        <div className="absolute right-2 top-2 z-20 flex flex-col gap-1">
          <button type="button" className="w-8 h-8 rounded-lg glass-panel text-sm font-black cursor-pointer" onClick={() => zoomBy(0.5)} aria-label="Acercar" data-voice-action="map-zoom-in">+</button>
          <button type="button" className="w-8 h-8 rounded-lg glass-panel text-sm font-black cursor-pointer" onClick={() => zoomBy(-0.5)} aria-label="Alejar" data-voice-action="map-zoom-out">−</button>
          <button type="button" className="w-8 h-8 rounded-lg glass-panel text-[10px] font-black cursor-pointer" onClick={() => { setZoom(1); setPan({x:0,y:0}); }} aria-label="Restablecer" data-voice-action="map-reset">1:1</button>
          <button
            type="button"
            className="w-8 h-8 rounded-lg glass-panel cursor-pointer flex items-center justify-center"
            onClick={() => setFiltrosAbiertos((v) => !v)}
            aria-label={lang === 'es' ? 'Capas del mapa' : 'Map layers'}
            aria-pressed={filtrosAbiertos}
            title={lang === 'es' ? 'Capas' : 'Layers'}
            style={{ color: filtrosAbiertos ? 'var(--accent-cyan)' : 'var(--text-primary)', border: filtrosAbiertos ? '1px solid var(--accent-cyan)' : undefined }}
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/></svg>
          </button>
          <button
            type="button"
            className="w-8 h-8 rounded-lg glass-panel cursor-pointer flex items-center justify-center"
            onClick={() => setModoMinimalista((v) => !v)}
            aria-label={lang === 'es' ? (modoMinimalista ? 'Modo completo' : 'Modo minimalista') : (modoMinimalista ? 'Full mode' : 'Minimal mode')}
            aria-pressed={modoMinimalista}
            title={lang === 'es' ? (modoMinimalista ? 'Activar modo completo' : 'Activar modo minimalista') : (modoMinimalista ? 'Enable full mode' : 'Enable minimal mode')}
            style={{ color: modoMinimalista ? 'var(--accent-amber)' : 'var(--text-primary)', border: modoMinimalista ? '1px solid var(--accent-amber)' : undefined }}
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              {modoMinimalista ? (
                <>
                  <path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
                  <polyline points="4 12 20 12" />
                  <polyline points="4 8 20 8" />
                </>
              ) : (
                <>
                  <path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
                  <polyline points="4 12 20 12" />
                  <polyline points="4 8 20 8" />
                  <polyline points="4 16 20 16" />
                  <line x1="12" y1="4" x2="12" y2="20" />
                </>
              )}
            </svg>
          </button>
        </div>

        {filtrosAbiertos && (
          <div className="absolute right-12 top-2 z-20 w-[min(280px,calc(100%-4rem))] rounded-xl border shadow-2xl p-2.5" style={{ background: 'color-mix(in srgb, var(--bg-card, #0f172a) 94%, transparent)', borderColor: 'var(--border-subtle)', backdropFilter: 'blur(10px)' }}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5">
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 opacity-80" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/></svg>
                <span className="text-[11px] font-extrabold uppercase tracking-wider">{lang === 'es' ? 'Capas del mapa' : 'Map layers'}</span>
              </div>
              <div className="flex gap-1">
                <button type="button" className="px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer" style={{ color: 'var(--text-muted)' }} onClick={() => setFiltros({ ruta: true, paradas: true, metro: true, bancos: true, salud: true, comida: true, comercios: true, servicios: true, ocio: true, publico: true })}>{lang === 'es' ? 'Todos' : 'All'}</button>
                <button type="button" className="px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer" style={{ color: 'var(--text-muted)' }} onClick={() => setFiltros({ ruta: false, paradas: false, metro: false, bancos: false, salud: false, comida: false, comercios: false, servicios: false, ocio: false, publico: false })}>{lang === 'es' ? 'Ninguno' : 'None'}</button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                ['ruta', lang === 'es' ? 'Rutas' : 'Routes', '#0073FF'],
                ['paradas', lang === 'es' ? 'Paradas' : 'Stops', '#94a3b8'],
                ['metro', lang === 'es' ? 'Metro' : 'Metro', '#ef4444'],
                ['bancos', lang === 'es' ? 'Bancos' : 'Banks', '#60a5fa'],
                ['salud', lang === 'es' ? 'Salud' : 'Health', '#3b9eff'],
                ['comida', lang === 'es' ? 'Comida' : 'Food', '#f59e0b'],
                ['comercios', lang === 'es' ? 'Comercios' : 'Shops', '#60a5fa'],
                ['servicios', lang === 'es' ? 'Servicios' : 'Services', '#c084fc'],
                ['ocio', lang === 'es' ? 'Ocio' : 'Leisure', '#f472b6'],
                ['publico', lang === 'es' ? 'Público' : 'Public', '#facc15'],
              ] as [FiltroMapa, string, string][]).map(([key, label, color]) => {
                const on = filtros[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFiltros((f) => ({ ...f, [key]: !f[key] }))}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer select-none text-left"
                    style={{
                      borderColor: on ? `${color}88` : 'var(--border-subtle)',
                      background: on ? `${color}18` : 'transparent',
                      color: on ? 'var(--text-primary)' : 'var(--text-muted, #94a3b8)',
                    }}
                    aria-pressed={on}
                  >
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: color, opacity: on ? 1 : 0.25, boxShadow: on ? `0 0 0 3px ${color}22` : 'none' }} />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <svg
          viewBox={viewBox}
          className="w-full h-auto block touch-none select-none"
          role="img"
          aria-label={t.mapTitle}
          style={{ cursor: drag ? 'grabbing' : zoom > 1 ? 'grab' : 'default' }}
          onWheel={(e) => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 0.3 : -0.3); }}
          onPointerDown={(e) => {
            arrastroRef.current = false;
            const svg = e.currentTarget as SVGSVGElement;
            pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            try { svg.setPointerCapture(e.pointerId); } catch { /* noop */ }
            if (pointersRef.current.size === 2) {
              const pts = Array.from(pointersRef.current.values());
              const dx = pts[0].x - pts[1].x;
              const dy = pts[0].y - pts[1].y;
              const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
              pinchRef.current = { dist: Math.hypot(dx, dy) || 1, zoom, pan: { ...pan }, mid };
              setDrag(null);
              return;
            }
            if (zoom <= 1) return;
            setDrag({ x: e.clientX, y: e.clientY, px: pan.x, py: pan.y });
          }}
          onPointerMove={(e) => {
            const svg = e.currentTarget as SVGSVGElement;
            if (pointersRef.current.has(e.pointerId)) pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            const rect = svg.getBoundingClientRect();
            if (pointersRef.current.size >= 2 && pinchRef.current) {
              arrastroRef.current = true;
              const pts = Array.from(pointersRef.current.values()).slice(0, 2);
              const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
              const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
              const start = pinchRef.current;
              const nextZoom = Math.max(1, Math.min(4, Math.round(start.zoom * (dist / start.dist) * 100) / 100));
              const vw0 = MAP_WIDTH / start.zoom;
              const vh0 = MAP_HEIGHT / start.zoom;
              const minX0 = Math.max(0, Math.min(MAP_WIDTH - vw0, -start.pan.x));
              const minY0 = Math.max(0, Math.min(MAP_HEIGHT - vh0, -start.pan.y));
              const svgMidX = minX0 + ((start.mid.x - rect.left) / rect.width) * vw0;
              const svgMidY = minY0 + ((start.mid.y - rect.top) / rect.height) * vh0;
              const vw1 = MAP_WIDTH / nextZoom;
              const vh1 = MAP_HEIGHT / nextZoom;
              const minX1 = svgMidX - ((mid.x - rect.left) / rect.width) * vw1;
              const minY1 = svgMidY - ((mid.y - rect.top) / rect.height) * vh1;
              const nextPan = clampPan(-minX1, -minY1, nextZoom);
              setZoom(nextZoom);
              setPan(nextPan);
              return;
            }
            if (!drag) return;
            arrastroRef.current = true;
            const scaleX = (MAP_WIDTH / zoom) / rect.width;
            const scaleY = (MAP_HEIGHT / zoom) / rect.height;
            setPan(clampPan(drag.px + (e.clientX - drag.x) * scaleX, drag.py + (e.clientY - drag.y) * scaleY));
          }}
          onPointerUp={(e) => {
            pointersRef.current.delete(e.pointerId);
            if (pointersRef.current.size < 2) pinchRef.current = null;
            if (pointersRef.current.size === 0) { setDrag(null); return; }
            if (pointersRef.current.size === 1) {
              const [, pt] = Array.from(pointersRef.current.entries())[0];
              if (zoomRef.current > 1) setDrag({ x: pt.x, y: pt.y, px: panRef.current.x, py: panRef.current.y });
              else setDrag(null);
            }
          }}
          onPointerCancel={(e) => {
            pointersRef.current.delete(e.pointerId);
            if (pointersRef.current.size < 2) pinchRef.current = null;
            if (pointersRef.current.size === 0) setDrag(null);
          }}
          onPointerLeave={(e) => {
            // En táctil, pointerleave puede dispararse; solo limpiar si no quedan punteros capturados.
            pointersRef.current.delete(e.pointerId);
            if (pointersRef.current.size < 2) pinchRef.current = null;
            if (pointersRef.current.size === 0) setDrag(null);
          }}
        >
          <rect x="0" y="0" width={MAP_WIDTH} height={MAP_HEIGHT} fill="var(--map-bg, #0b1220)" />
          {/* OSM streets */}
          <g opacity="0.9">
            {streetPaths.map((s, i) => (
              <path key={i} d={s.d} fill="none" stroke={streetColor(s.clase)} strokeWidth={streetWidth(s.clase) / Math.max(1, zoom * 0.55)} strokeLinecap="round" strokeLinejoin="round" />
            ))}
          </g>

          {/* Metro lines (datos locales) */}
          {filtros.metro && metroLines.length > 0 && (
            <g opacity="0.85">
              {metroLines.map((l) => (
                <g key={`mline-${l.linea}`}>
                  <path d={l.d} fill="none" stroke={l.color} strokeWidth={2.8 / Math.max(1, zoom * 0.45)} strokeLinecap="round" strokeLinejoin="round" opacity="0.55" />
                  <path d={l.d} fill="none" stroke={l.color} strokeWidth={1.6 / Math.max(1, zoom * 0.45)} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${4 / Math.max(1, zoom * 0.45)} ${3 / Math.max(1, zoom * 0.45)}`} />
                </g>
              ))}
              {metroLines.flatMap((l) => l.estaciones.map((s, i) => (
                <g key={`mst-${l.linea}-${i}-${s.nombre}`}>
                  <circle cx={s.x} cy={s.y} r={(s.transferencia ? 2.4 : 1.8) / Math.max(1, zoom * 0.45)} fill="var(--map-bg,#0b1220)" stroke={l.color} strokeWidth={1 / Math.max(1, zoom * 0.45)} />
                  {(zoom >= 2.4 || s.transferencia) && (
                    <text x={s.x + 3 / Math.max(1, zoom * 0.4)} y={s.y - 2.5 / Math.max(1, zoom * 0.4)} fontSize={Math.max(2.3, 3.8 / Math.max(1, zoom * 0.5))} fill={l.color} opacity="0.9" style={{ paintOrder: 'stroke', stroke: 'var(--map-bg,#0b1220)', strokeWidth: 1.5 / Math.max(1, zoom * 0.5), strokeLinejoin: 'round' }}>
                      {s.nombre.slice(0, 16)}
                    </text>
                  )}
                </g>
              )))}
            </g>
          )}

          {/* Route */}
          {(() => {
            if (!filtros.ruta) return null;
            if (geojsonPaths.length > 0 && routeMode !== 'walk') {
              const activeColor = nearestMatch?.color || strokeColor;
              return (
                <g>
                  {geojsonPaths.map((pStr, i) => (
                    <g key={i}>
                      <path d={pStr} fill="none" stroke={activeColor} strokeWidth={7 / Math.max(1, zoom*0.45)} strokeLinecap="round" strokeLinejoin="round" opacity="0.22" />
                      <path d={pStr} fill="none" stroke={activeColor} strokeWidth={3.5 / Math.max(1, zoom*0.45)} strokeLinecap="round" strokeLinejoin="round" className="route-animated" />
                    </g>
                  ))}
                  {walkPath && (
                    <path d={walkPath} fill="none" stroke={activeColor} strokeWidth={2.5 / Math.max(1, zoom*0.45)} strokeDasharray="4,4" strokeLinecap="round" strokeLinejoin="round" />
                  )}
                </g>
              );
            }
            const p = routePath;
            return p ? (
              <g>
                <path d={p} fill="none" stroke={strokeColor} strokeWidth={7 / Math.max(1, zoom*0.45)} strokeLinecap="round" strokeLinejoin="round" opacity="0.22" />
                <path d={p} fill="none" stroke={strokeColor} strokeWidth={3.5 / Math.max(1, zoom*0.45)} strokeLinecap="round" strokeLinejoin="round" className="route-animated" />
                {walkPath && (
                  <path d={walkPath} fill="none" stroke={strokeColor} strokeWidth={2.5 / Math.max(1, zoom*0.45)} strokeDasharray="4,4" strokeLinecap="round" strokeLinejoin="round" />
                )}
              </g>
            ) : null;
          })()}

          {/* Live Units projected */}
          {liveUnits && liveUnits.length > 0 && (
            <g>
              {liveUnits.map((u) => {
                const pr = project({ lat: u.lat, lng: u.lon });
                if (pr.x < -20 || pr.x > MAP_WIDTH + 20 || pr.y < -20 || pr.y > MAP_HEIGHT + 20) return null;
                const label = u.route_name || u.unit_id;
                return (
                  <g key={u.unit_id || `${u.lat},${u.lon}`}>
                    <circle cx={pr.x} cy={pr.y} r={4.5 / Math.max(1, zoom*0.45)} fill="#10b981" stroke="#ffffff" strokeWidth={1.5 / Math.max(1, zoom*0.45)} />
                    <text x={pr.x} y={pr.y - 7 / Math.max(1, zoom*0.45)} textAnchor="middle" fontSize={Math.max(3, 5.5 / Math.max(1, zoom*0.5))} fontWeight="800" fill="#10b981" style={{ paintOrder: 'stroke', stroke: 'var(--map-bg, #0b1220)', strokeWidth: 2, strokeLinejoin: 'round' }}>
                      {label}
                    </text>
                  </g>
                );
              })}
            </g>
          )}

          {/* Street labels appear on zoom (alineadas a la calle para reducir ruido visual) */}
          {streetLabels.length > 0 && (
            <g>
              <defs>
                {streetLabels.map((sl) => <path key={`p-${sl.id}`} id={sl.id} d={sl.d} />)}
              </defs>
              {streetLabels.map((sl) => (
                <text
                  key={sl.id}
                  fontSize={Math.max(3, 4.8 / Math.max(1, zoom * 0.55))}
                  fill="var(--text-primary, #e2e8f0)"
                  opacity="0.72"
                  style={{ paintOrder: 'stroke', stroke: 'var(--map-bg,#0b1220)', strokeWidth: 1.8 / Math.max(1, zoom * 0.5), strokeLinejoin: 'round' }}
                >
                  <textPath href={`#${sl.id}`} startOffset="50%" textAnchor="middle">{sl.name.slice(0, 26)}</textPath>
                </text>
              ))}
            </g>
          )}

          {/* POIs locales (OSM) */}
          {!soloLugares && visiblePois.length > 0 && (
            <g opacity="0.9">
              {visiblePois.map((p, i) => (
                <g key={`poi-${p.id}-${i}`}>
                  <circle cx={p.x} cy={p.y} r={1.9 / Math.max(1, zoom * 0.45)} fill={p.color} stroke="var(--map-bg,#0b1220)" strokeWidth={0.7 / Math.max(1, zoom * 0.45)} opacity="0.85" />
                  {zoom >= 2.6 && (
                    <text x={p.x + 2.8 / Math.max(1, zoom * 0.4)} y={p.y - 2.4 / Math.max(1, zoom * 0.4)} fontSize={Math.max(2.2, 3.6 / Math.max(1, zoom * 0.5))} fill={p.color} opacity="0.9" style={{ paintOrder: 'stroke', stroke: 'var(--map-bg,#0b1220)', strokeWidth: 1.2 / Math.max(1, zoom * 0.5), strokeLinejoin: 'round' }}>
                      {p.nombre.slice(0, 16)}
                    </text>
                  )}
                </g>
              ))}
            </g>
          )}

          {/* Nearby OSM stops */}
          {filtros.paradas && <g>
            {nearbyStops.map((s, i) => (
              <g key={`${s.nombre}-${i}`}>
                <circle cx={s.x} cy={s.y} r={1.7 / Math.max(1, zoom*0.45)} fill="#fff" stroke={strokeColor} strokeWidth={0.8 / Math.max(1, zoom*0.45)} opacity="0.75" />
                {(zoom >= 2.2 || i < 3) && <text x={s.x + 3/Math.max(1,zoom*0.4)} y={s.y - 3/Math.max(1,zoom*0.4)} fontSize={Math.max(2.4, 4.2 / Math.max(1, zoom * 0.5))} fill="var(--text-muted, #94a3b8)" opacity="0.85" style={{ paintOrder:'stroke', stroke:'var(--map-bg,#0b1220)', strokeWidth:1.4/Math.max(1,zoom*0.5), strokeLinejoin:'round' }}>{s.nombre.slice(0,18)}</text>}
              </g>
            ))}
          </g>}

          {/* Destination stops from data */}
          {filtros.paradas && <g>
            {destination.stops.map((stop, i) => {
              const sp = project({ lat: destination.lat + (stop.y - destination.coords.y) * -0.00012, lng: destination.lng + (stop.x - destination.coords.x) * 0.00012 });
              // Prefer real stop projection if close to dest; fallback to schematic-relative
              const use = (Math.abs(stop.x - destination.coords.x) < 2 && Math.abs(stop.y - destination.coords.y) < 2) ? d : sp;
              return (
                <g key={`ds-${i}`}>
                  <circle cx={use.x} cy={use.y} r={2.4 / Math.max(1, zoom*0.45)} fill="#fff" stroke={strokeColor} strokeWidth={1.2 / Math.max(1, zoom*0.45)} opacity="0.9" />
                </g>
              );
            })}
          </g>}

          {/* Network totems */}
          <g>
            {NETWORK_TOTEMS.map((tt) => {
              const tp = project({ lat: tt.lat, lng: tt.lng });
              const isOriginActive = (Math.abs(tp.x - o.x) < 28 && Math.abs(tp.y - o.y) < 16) || String(origenDest?.id || '') === String(tt.id);
              const isDestActive = !sameOriginDest && (Math.abs(tp.x - d.x) < 12 && Math.abs(tp.y - d.y) < 12);
              if (isOriginActive || isDestActive) return null;
              return (
                <g key={tt.id}>
                  <circle cx={tp.x} cy={tp.y} r="3.5" fill="#fbbf24" stroke="#0f172a" strokeWidth="1" />
                  {!isOriginActive && (
                    <text x={tp.x} y={tp.y + 10} textAnchor="middle" fontSize="5.8" fontWeight="700" fill="#fbbf24" style={{ paintOrder:'stroke', stroke:'var(--map-bg,#0b1220)', strokeWidth:2, strokeLinejoin:'round' }}>
                      {pick(tt.name, lang).replace('Tótem ','').replace(' Totem','')}
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* Origin */}
          <g>
            <circle cx={o.x} cy={o.y} r={10 / Math.max(1, zoom*0.45)} fill="#0073FF" className="marker-pulse" />
            <circle cx={o.x} cy={o.y} r={5.5 / Math.max(1, zoom*0.45)} fill="#0073FF" stroke="#fff" strokeWidth={2 / Math.max(1, zoom*0.45)} />
            <rect x={o.x - 32/Math.max(1,zoom*0.45)} y={originLabelY - 9/Math.max(1,zoom*0.45)} width={64/Math.max(1,zoom*0.45)} height={12/Math.max(1,zoom*0.45)} rx={4/Math.max(1,zoom*0.45)} fill="#0f172a" opacity="0.92" />
            <text x={o.x} y={originLabelY} textAnchor="middle" fontSize={Math.max(3.5, 6.5 / Math.max(1, zoom * 0.5))} fontWeight="900" fill="#0073FF">{origenLabel.slice(0, 16)}</text>
          </g>

          {/* Destination */}
          {!sameOriginDest ? (
            <g>
              <circle cx={d.x} cy={d.y} r={10 / Math.max(1, zoom*0.45)} fill="#f43f5e" className="marker-pulse" />
              <circle cx={d.x} cy={d.y} r={6 / Math.max(1, zoom*0.45)} fill="#f43f5e" stroke="#fff" strokeWidth={2 / Math.max(1, zoom*0.45)} />
              <rect x={d.x - 40/Math.max(1,zoom*0.45)} y={destLabelY - 9/Math.max(1,zoom*0.45)} width={80/Math.max(1,zoom*0.45)} height={12/Math.max(1,zoom*0.45)} rx={4/Math.max(1,zoom*0.45)} fill="#f43f5e" opacity="0.95" />
              <text x={d.x} y={destLabelY} textAnchor="middle" fontSize={Math.max(3.5, 6.5 / Math.max(1, zoom * 0.5))} fontWeight="900" fill="#fff">{destNombre.slice(0,18)}</text>
            </g>
          ) : null}

          {/* Lugares cercanos marcados por Laura (farmacia, comida, comercio...).
              Cada punto es un botón: al tocarlo se abre su ficha con imagen. */}
          {marcadores.map((p) => {
            const pp = project({ lat: p.lat, lng: p.lng });
            const py = pp.y < 30 ? pp.y + 22 : pp.y - 14;
            const abrir = () => { if (!arrastroRef.current) onPlaceClick?.(p); };
            return (
              <g
                key={`${p.id || p.name}-${p.lat}-${p.lng}`}
                data-map-place={p.id}
                data-voice-action="place-card"
                role="button"
                tabIndex={0}
                aria-label={p.name}
                style={{ cursor: 'pointer' }}
                onClick={abrir}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); } }}
              >
                <title>{p.name}</title>
                <circle cx={pp.x} cy={pp.y} r={13 / Math.max(1, zoom * 0.45)} fill="#fbbf24" className="marker-pulse" />
                <circle cx={pp.x} cy={pp.y} r={7 / Math.max(1, zoom * 0.45)} fill="#fbbf24" stroke="#fff" strokeWidth={2.5 / Math.max(1, zoom * 0.45)} />
                <text x={pp.x} y={pp.y + 2.5 / Math.max(1, zoom * 0.45)} textAnchor="middle" fontSize={Math.max(4, 7 / Math.max(1, zoom * 0.5))} fontWeight="900" fill="#0f172a">★</text>
                {marcadores.length <= 3 ? (
                  <>
                    <rect x={pp.x - 44 / Math.max(1, zoom * 0.45)} y={py - 10 / Math.max(1, zoom * 0.45)} width={88 / Math.max(1, zoom * 0.45)} height={13 / Math.max(1, zoom * 0.45)} rx={5 / Math.max(1, zoom * 0.45)} fill="#fbbf24" opacity="0.96" />
                    <text x={pp.x} y={py} textAnchor="middle" fontSize={Math.max(3.5, 6.5 / Math.max(1, zoom * 0.5))} fontWeight="900" fill="#0f172a">{p.name.slice(0, 20)}</text>
                  </>
                ) : null}
              </g>
            );
          })}

          {/* Eventos que Laura marcó: se agrupan por zona, se pueden tocar. */}
          {eventosRender.map(({ ev, ox, oy }) => {
            const pr = project({ lat: ev.lat, lng: ev.lng });
            const ep = { x: pr.x + ox, y: pr.y + oy };
            const abrir = () => { if (!arrastroRef.current) onEventClick?.(ev.id); };
            return (
              <g
                key={`ev-${ev.id}-${ev.lat}-${ev.lng}`}
                data-map-event={ev.id}
                data-voice-action="event-card"
                role="button"
                tabIndex={0}
                aria-label={ev.name}
                style={{ cursor: 'pointer' }}
                onClick={abrir}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); } }}
              >
                <title>{ev.name}</title>
                <circle cx={ep.x} cy={ep.y} r={12 / Math.max(1, zoom * 0.45)} fill="#f472b6" className="marker-pulse" />
                <circle cx={ep.x} cy={ep.y} r={7 / Math.max(1, zoom * 0.45)} fill="#f472b6" stroke="#fff" strokeWidth={2.5 / Math.max(1, zoom * 0.45)} />
                <text x={ep.x} y={ep.y + 2.5 / Math.max(1, zoom * 0.45)} textAnchor="middle" fontSize={Math.max(4, 7 / Math.max(1, zoom * 0.5))} fontWeight="900" fill="#4a044e">♪</text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mt-2 px-1 text-[10px] font-semibold">
        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: '#0073FF' }} /><span>{t.legendOrigin}</span></div>
        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /><span>{t.legendDest}</span></div>
        {filtros.ruta && <div className="flex items-center gap-1.5"><span className="w-3 h-0.5 inline-block" style={{background:strokeColor}} /><span>{routeMode==='bus'?t.modeBus:t.modeWalk} ({liveUnits.length} GPS)</span></div>}
        {filtros.paradas && <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-white border border-slate-400 inline-block" /><span>{lang==='es'?'Paradas OSM':'OSM stops'}</span></div>}
        {filtros.metro && <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full inline-block" style={{background:'#ef4444'}} /><span>Metro</span></div>}
        {!soloLugares && (filtros.bancos || filtros.salud || filtros.comida || filtros.comercios || filtros.servicios || filtros.ocio || filtros.publico) && <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" /><span>{lang==='es'?'POIs locales':'Local POIs'}</span></div>}
        {marcadores.length ? <div className="flex items-center gap-1.5 col-span-2 sm:col-span-4"><span className="w-2.5 h-2.5 rounded-full inline-block" style={{background:'#fbbf24'}} /><span>{lang==='es'?'Lugares marcados por Laura (tócalos para ver la ficha)':'Places marked by Laura (tap for details)'}: {marcadores.length} — {marcadores.slice(0,3).map(p=>p.name).join(', ')}</span></div> : null}
        {eventos.length ? <div className="flex items-center gap-1.5 col-span-2 sm:col-span-4"><span className="w-2.5 h-2.5 rounded-full inline-block" style={{background:'#f472b6'}} /><span>{lang==='es'?'Eventos marcados por Laura (tócalos para ver la foto)':'Events marked by Laura (tap for the photo)'}: {eventos.length} — {eventos.slice(0,3).map(e=>e.name).join(', ')}</span></div> : null}
      </div>
    </div>
  );
}
