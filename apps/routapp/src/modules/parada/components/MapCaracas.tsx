import { useEffect, useMemo, useState } from 'react';
import type { Destination, Lang, NearbyPlace } from '../data/types';
import { CURRENT_TOTEM } from '../data/totems';
import { getDestination } from '../data/destinations';
import { fetchRoutePoints, fetchMetro, type MetroData } from '../lib/api';
import { getI18n, pick } from '../data/i18n';
import { UnifiedCaracasMap, useLiveGps, fetchNearestRoutes, type NearestRouteMatch, type MapCustomMarker } from '../../../shared/geo';
import type { NearestAdSiteResult } from '../lib/ads';

interface Props {
  destination: Destination;
  lang: Lang;
  routeMode: 'bus' | 'walk' | 'drive';
  desdeId?: string;
  place?: NearbyPlace | null;
  places?: NearbyPlace[];
  eventos?: EventMarker[];
  publicidad?: NearestAdSiteResult | null;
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

function distM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dx = (a.lng - b.lng) * 111320 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  const dy = (a.lat - b.lat) * 110540;
  return Math.hypot(dx, dy);
}

export function MapCaracas({ destination, lang, routeMode, desdeId, place, places = [], eventos = [], publicidad = null, soloLugares = false, onSetRouteMode, onPlaceClick, onEventClick }: Props) {
  const [metro, setMetro] = useState<MetroData | null>(null);
  const [route, setRoute] = useState<{ lat: number; lng: number }[]>([]);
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

  useEffect(() => {
    let on = true;
    fetchMetro().then(d => { if (on) setMetro(d); }).catch(() => {});
    return () => { on = false; };
  }, []);

  const t = getI18n(lang);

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

  const mapCenter = useMemo<[number, number]>(
    () => [(origin.lat + dest.lat) / 2, (origin.lng + dest.lng) / 2],
    [origin.lat, origin.lng, dest.lat, dest.lng]
  );

  useEffect(() => {
    let on = true;
    setRoute([]);
    const destinoRuta = place ? `${place.lat},${place.lng}` : destination.id;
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
  }, [destination.id, routeMode, desdeId, place?.lat, place?.lng, place]);

  useEffect(() => {
    let on = true;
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
  }, [dest.lat, dest.lng, origin.lat, origin.lng, place]);

  // Deduplicación de marcadores (hasta 24 lugares)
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

  // Deduplicación de eventos por id
  const eventosRender = useMemo(() => {
    const seen = new Set<string>();
    const out: EventMarker[] = [];
    for (const ev of eventos) {
      if (seen.has(ev.id)) continue;
      seen.add(ev.id);
      out.push(ev);
    }
    return out;
  }, [eventos]);

  const sitioPublicitario = publicidad?.selected || null;
  const customMarkers: MapCustomMarker[] = [
    ...marcadores.map((p: NearbyPlace) => ({
      id: `place-${p.id || p.name}-${p.lat}-${p.lng}`,
      lat: p.lat,
      lng: p.lng,
      label: p.name,
      color: '#fbbf24',
      onClick: () => onPlaceClick?.(p),
    })),
    ...eventosRender.map((ev: EventMarker) => ({
      id: `ev-${ev.id}`,
      lat: ev.lat,
      lng: ev.lng,
      label: ev.name,
      color: '#f472b6',
      onClick: () => onEventClick?.(ev.id),
    })),
    ...(sitioPublicitario ? [{
      id: `publicidad-${sitioPublicitario.site_id}`,
      lat: sitioPublicitario.lat,
      lng: sitioPublicitario.lng,
      label: `${sitioPublicitario.site_name} · ${sitioPublicitario.mode === 'walk' ? 'a pie' : 'vehículo particular'} · ${sitioPublicitario.duration_min} min`,
      color: '#8b5cf6',
      radius: 10,
    }] : []),
  ];
  const publicidadLegs = sitioPublicitario && Array.isArray(sitioPublicitario.points) && sitioPublicitario.points.length > 1
    ? [{ type: sitioPublicitario.mode === 'walk' ? 'walk' as const : 'ride' as const, pts: sitioPublicitario.points, color: '#8b5cf6' }]
    : [];
  const mapCenterPublicidad: [number, number] | null = sitioPublicitario ? [sitioPublicitario.lat, sitioPublicitario.lng] : null;

  return (
    <div className="glass-panel p-2 sm:p-2.5 overflow-hidden" data-voice-action="mapa">
      <div className="flex items-center justify-between mb-2 px-1">
        <h3 className="text-xs font-bold uppercase tracking-wide opacity-80">{t.mapTitle}</h3>
        <div className="flex items-center gap-1.5 bg-slate-800/40 p-1 rounded-lg border border-white/10">
          <button
            type="button"
            onClick={() => onSetRouteMode('bus')}
            className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${routeMode === 'bus' ? 'bg-sky-500 text-white shadow' : 'text-slate-300 hover:text-white'}`}
            data-voice-action="mode-bus"
          >
            {t.modeBus}
          </button>
          <button
            type="button"
            onClick={() => onSetRouteMode('walk')}
            className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${routeMode === 'walk' ? 'bg-sky-500 text-white shadow' : 'text-slate-300 hover:text-white'}`}
            data-voice-action="mode-walk"
          >
            {t.modeWalk}
          </button>
        </div>
      </div>

      <div className="relative rounded-xl overflow-hidden border" style={{ height: 'clamp(300px, 44vh, 480px)', borderColor: 'var(--border-subtle)' }}>
        <UnifiedCaracasMap
          surface="kiosk"
          height="100%"
          theme={isDay ? 'light' : 'dark'}
          center={mapCenterPublicidad || mapCenter}
          originPoint={{ lat: origin.lat, lng: origin.lng, label: origenLabel }}
          destinationPoint={sameOriginDest ? null : { lat: dest.lat, lng: dest.lng, label: destNombre }}
          consultedRoute={!sitioPublicitario && !soloLugares && !sameOriginDest ? nearestMatch : null}
          plan={publicidadLegs.length > 0
            ? { legs: publicidadLegs }
            : (!soloLugares && !sameOriginDest && route.length > 1 ? { legs: [{ type: routeMode === 'walk' ? 'walk' : 'ride', pts: route.map((p) => [p.lat, p.lng] as [number, number]), color: strokeColor }] } : undefined)}
          customMarkers={customMarkers}
          metroStatus={metro?.lineas?.length ? { estado: 'Operativo' } : null}
        />
      </div>
      {sitioPublicitario ? (
        <div role="status" aria-live="polite" style={{ marginTop: 8, padding: '8px 10px', borderRadius: 10, background: 'rgba(139,92,246,.16)', border: '1px solid rgba(139,92,246,.45)', fontSize: 12, lineHeight: 1.4 }}>
          <strong>{lang === 'en' ? 'Nearest advertising site:' : 'Sede publicitaria más cercana:'} {sitioPublicitario.site_name}</strong>
          <span style={{ display: 'block' }} data-ad-mode={sitioPublicitario.mode}>
            {sitioPublicitario.mode === 'walk' ? (lang === 'en' ? 'Walking' : 'A pie') : (lang === 'en' ? 'Private vehicle (outside walking coverage)' : 'Vehículo particular (fuera de cobertura peatonal)')}
            {' · '}{sitioPublicitario.duration_min} min
            {' · '}{sitioPublicitario.distance_m >= 1000 ? `${(sitioPublicitario.distance_m / 1000).toFixed(2)} km` : `${sitioPublicitario.distance_m} m`}
            {sitioPublicitario.is_fallback ? ' · alternativa vehicular' : ''}
          </span>
        </div>
      ) : null}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mt-2 px-1 text-[10px] font-semibold">
        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: '#0073FF' }} /><span>{t.legendOrigin}</span></div>
        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /><span>{t.legendDest}</span></div>
        <div className="flex items-center gap-1.5"><span className="w-3 h-0.5 inline-block" style={{ background: strokeColor }} /><span>{routeMode === 'bus' ? t.modeBus : t.modeWalk} ({liveUnits.length} GPS)</span></div>
        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: '#ef4444' }} /><span>Metro</span></div>
        {marcadores.length ? <div className="flex items-center gap-1.5 col-span-2 sm:col-span-4"><span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: '#fbbf24' }} /><span>{lang === 'es' ? 'Lugares marcados por Laura (tócalos para ver la ficha)' : 'Places marked by Laura (tap for details)'}: {marcadores.length} — {marcadores.slice(0, 3).map((p: NearbyPlace) => p.name).join(', ')}</span></div> : null}
        {eventos.length ? <div className="flex items-center gap-1.5 col-span-2 sm:col-span-4"><span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: '#f472b6' }} /><span>{lang === 'es' ? 'Eventos marcados por Laura (tócalos para ver la foto)' : 'Events marked by Laura (tap for the photo)'}: {eventos.length} — {eventos.slice(0, 3).map((e: EventMarker) => e.name).join(', ')}</span></div> : null}
      </div>
    </div>
  );
}
