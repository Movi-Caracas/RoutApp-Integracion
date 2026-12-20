import { useState, useEffect } from 'react';
import type { Destination, Lang, NearbyPlace } from '../data/types';
import { getI18n, pick } from '../data/i18n';
import { getDestination } from '../data/destinations';
import { CURRENT_TOTEM, NETWORK_TOTEMS } from '../data/totems';
import { MAP_BOUNDS, MAP_HEIGHT, MAP_WIDTH } from '../lib/map';
import { useLiveGps, fetchNearestRoutes, type NearestRouteMatch } from '../../../shared/geo';
import { Icon } from './Icon';
import { MapCaracas, type EventMarker } from './MapCaracas';
import type { NearestAdSiteResult } from '../lib/ads';

function unprojectSvg(x: number, y: number): { lat: number; lng: number } {
  return {
    lng: MAP_BOUNDS.lngMin + (x / MAP_WIDTH) * (MAP_BOUNDS.lngMax - MAP_BOUNDS.lngMin),
    lat: MAP_BOUNDS.latMax - (y / MAP_HEIGHT) * (MAP_BOUNDS.latMax - MAP_BOUNDS.latMin),
  };
}

function finiteSvgPoint(x?: number, y?: number): { lat: number; lng: number } | null {
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return unprojectSvg(x, y);
}

function parseDistM(dist?: string): number | undefined {
  if (!dist) return undefined;
  const km = dist.match(/([\d.,]+)\s*km/i);
  if (km) return Math.round(parseFloat(km[1].replace(',', '.')) * 1000);
  const m = dist.match(/([\d.,]+)\s*m/i);
  if (m) return Math.round(parseFloat(m[1].replace(',', '.')));
  return undefined;
}

interface DestinationViewProps {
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
  onBack: () => void;
  onPlaceClick?: (place: NearbyPlace) => void;
  onEventClick?: (eventId: string) => void;
}

export function DestinationView({
  destination,
  lang,
  routeMode,
  desdeId,
  place,
  places = [],
  eventos = [],
  publicidad = null,
  soloLugares = false,
  onSetRouteMode,
  onBack,
  onPlaceClick,
  onEventClick,
}: DestinationViewProps) {
  const t = getI18n(lang);
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);

  const { liveUnits } = useLiveGps({ enabled: true, intervalMs: 5000 });
  const [nearestMatch, setNearestMatch] = useState<NearestRouteMatch | null>(null);

  useEffect(() => {
    const originDest = desdeId ? getDestination(desdeId) : null;
    const originLat = originDest ? originDest.lat : CURRENT_TOTEM.lat;
    const originLng = originDest ? originDest.lng : CURRENT_TOTEM.lng;

    fetchNearestRoutes(destination.lat, destination.lng, originLat, originLng, 3)
      .then((res) => {
        if (res && res.matches && res.matches.length > 0) {
          setNearestMatch(res.matches[0]);
        } else {
          setNearestMatch(null);
        }
      })
      .catch(() => {
        setNearestMatch(null);
      });
  }, [destination.lat, destination.lng, desdeId]);

  const matchedUnitsCount = nearestMatch
    ? liveUnits.filter((u) => {
        const rName = (u.route_name || '').toLowerCase();
        const mName = (nearestMatch.name || '').toLowerCase();
        const mCode = (nearestMatch.route_code || '').toLowerCase();
        return Boolean(rName && ((mName && rName.includes(mName)) || (mCode && rName.includes(mCode))));
      }).length
    : liveUnits.length;
  const liveUnitsCount = matchedUnitsCount > 0 ? matchedUnitsCount : liveUnits.length;

  return (
    <section className="nx-route flex-1 flex flex-col anim-fade-in-scale">
      <div className="nx-route-head">
        <button
          type="button"
          onClick={onBack}
          data-voice-action="volver"
          className="nx-back flex items-center gap-2"
        >
          <span className="inline-flex">
            <Icon name="back" className="w-3.5 h-3.5" />
          </span>
          <span>{t.backBtn}</span>
        </button>
        <span className="nx-eyebrow nx-num">{lang === 'en' ? 'Route / Live' : 'Ruta / En vivo'}</span>
      </div>

      <div className="nx-panel nx-route-hero">
        <div className="min-w-0">
          <p className="nx-eyebrow">{t.routeFromPrefix}:</p>
          <h2 className="nx-route-title nx-title">{pick(destination.name, lang)}</h2>
          <p className="nx-route-meta">{pick(destination.desc, lang)}</p>
          {desdeId ? (
            <p className="nx-route-meta nx-num mt-2" style={{ color: 'var(--nx-accent)' }}>
              {lang === 'en' ? 'From' : 'Desde'} {pick(getDestination(desdeId)?.name ?? destination.name, lang)} → {pick(destination.name, lang)}
            </p>
          ) : null}
          {place ? (
            <p className="nx-route-meta mt-1" style={{ color: 'var(--nx-amber)' }}>
              📍 {place.name}{place.distance_m ? ` · ${Math.round(place.distance_m)} m` : ''}
            </p>
          ) : null}

          {nearestMatch ? (
            <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border" style={{ background: 'var(--nx-surface-2)', borderColor: 'var(--nx-line)' }}>
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: nearestMatch.color || 'var(--nx-accent)' }} />
              <div className="text-xs">
                <span className="nx-title font-bold">{nearestMatch.name}</span>
                {nearestMatch.nearest_stop ? (
                  <span className="nx-route-meta ml-1.5">· {lang === 'en' ? 'Nearest stop' : 'Parada más cercana'}: {nearestMatch.nearest_stop.nombre || 'Parada'}</span>
                ) : null}
                {nearestMatch.walk_leg && nearestMatch.walk_leg.needed ? (
                  <span className="nx-route-meta ml-1.5">· {lang === 'en' ? 'Walk' : 'Tramo a pie'}: {nearestMatch.walk_leg.distance_m}m</span>
                ) : null}
                <span className="nx-num ml-2 px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ background: 'rgba(56, 189, 248, 0.16)', color: 'var(--nx-cyan)' }}>
                  {liveUnitsCount} {lang === 'en' ? 'GPS units live' : 'unidades GPS en vivo'}
                </span>
              </div>
            </div>
          ) : null}
        </div>
        <div className="text-right shrink-0">
          <span
            className="nx-route-flag"
            style={{ backgroundColor: destination.lineColor }}
          >
            {pick(destination.lineBadge, lang)}
          </span>
          <p className="nx-route-meta nx-num mt-2">{destination.distance}</p>
        </div>
      </div>

      <div className="nx-mode-grid">
        <button
          type="button"
          onClick={() => onSetRouteMode('walk')}
          data-voice-action="mode-walk"
          className={`flex items-center gap-3 p-3 rounded-2xl border text-left transition-all ${routeMode === 'walk' ? 'ring-2 ring-sky-400/60 bg-sky-500/10' : 'bg-white/5 hover:bg-white/10'} ${routeMode === 'walk' ? '' : 'border-white/15'}`}
          style={{ borderColor: routeMode === 'walk' ? 'var(--nx-accent)' : 'var(--nx-line)', color: 'var(--nx-text)' }}
        >
          <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'rgba(59, 158, 255, 0.25)', color: 'var(--nx-text)' }}>
            <Icon name="walk" className="w-5 h-5" />
          </span>
          <span className="min-w-0">
            <span className="nx-eyebrow block text-xs font-semibold" style={{ color: 'var(--nx-text-2)' }}>{lang === 'en' ? 'On foot' : 'A pie'}</span>
            <span className="nx-num text-sm font-bold block" style={{ color: 'var(--nx-text)' }}>{pick(destination.walkTime, lang)}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => onSetRouteMode('bus')}
          data-voice-action="mode-bus"
          className={`flex items-center gap-3 p-3 rounded-2xl border text-left transition-all ${routeMode === 'bus' ? 'ring-2 ring-sky-400/60 bg-sky-500/10' : 'bg-white/5 hover:bg-white/10'}`}
          style={{ borderColor: routeMode === 'bus' ? 'var(--nx-accent)' : 'var(--nx-line)', color: 'var(--nx-text)' }}
        >
          <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'rgba(56, 189, 248, 0.25)', color: 'var(--nx-text)' }}>
            <Icon name="bus" className="w-5 h-5" />
          </span>
          <span className="min-w-0">
            <span className="nx-eyebrow block text-xs font-semibold" style={{ color: 'var(--nx-text-2)' }}>{lang === 'en' ? 'Public' : 'Público'}</span>
            <span className="nx-num text-sm font-bold block" style={{ color: 'var(--nx-text)' }}>{pick(destination.busTime, lang)}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => onSetRouteMode('drive')}
          data-voice-action="mode-drive"
          className={`flex items-center gap-3 p-3 rounded-2xl border text-left transition-all ${routeMode === 'drive' ? 'ring-2 ring-amber-400/60 bg-amber-500/10' : 'bg-white/5 hover:bg-white/10'}`}
          style={{ borderColor: routeMode === 'drive' ? 'var(--nx-amber)' : 'var(--nx-line)', color: 'var(--nx-text)' }}
        >
          <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'rgba(245, 158, 11, 0.25)', color: 'var(--nx-text)' }}>
            <Icon name="car" className="w-5 h-5" />
          </span>
          <span className="min-w-0">
            <span className="nx-eyebrow block text-xs font-semibold" style={{ color: 'var(--nx-text-2)' }}>{lang === 'en' ? 'By car' : 'En carro'}</span>
            <span className="nx-num text-sm font-bold block" style={{ color: 'var(--nx-text)' }}>{lang === 'en' ? 'Traffic' : 'Según tráfico'}</span>
          </span>
        </button>
      </div>

      <div className="nx-map-shell">
        <MapCaracas
          destination={destination}
          lang={lang}
          routeMode={routeMode}
          desdeId={desdeId}
          place={place}
          places={places}
          eventos={eventos}
          publicidad={publicidad}
          soloLugares={soloLugares}
          onSetRouteMode={onSetRouteMode}
          onPlaceClick={onPlaceClick}
          onEventClick={onEventClick}
        />
      </div>

      <div className="nx-list-grid grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="nx-panel p-3">
          <h3 className="nx-eyebrow flex items-center gap-1.5 mb-2">
            <span className="inline-flex"><Icon name="stop" className="w-3.5 h-3.5" /></span>
            <span>{t.stopsListTitle}</span>
          </h3>
          <ul className="space-y-2 text-xs">
            {destination.stops.map((stop, index) => {
              const img = stop.image ? `/parada/${stop.image.replace(/^\//, '')}` : '';
              const alt = pick(stop.name, lang);
              const inner = (
                <>
                  {img ? <img src={img} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0 border" style={{ borderColor: 'var(--nx-line)' }} loading="lazy" /> : <span className="nx-num w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center shrink-0" style={{ background: 'var(--nx-accent)', color: '#04101e' }}>{index + 1}</span>}
                  <div className="min-w-0 flex-1">
                    <div className="nx-title text-sm font-semibold leading-tight">{alt}</div>
                    <div className="nx-eyebrow mt-0.5 flex items-center gap-1.5">{stop.type}{img ? <span style={{ color: 'var(--nx-accent)' }}>· Ampliar</span> : null}</div>
                  </div>
                </>
              );
              return (
                <li key={`${stop.x}-${stop.y}-${index}`} className="border-b last:border-b-0 pb-2 last:pb-0" style={{ borderColor: 'var(--nx-line)' }}>
                  {img ? <button type="button" onClick={() => setLightbox({ src: img, alt })} className="flex items-center gap-2.5 hover:opacity-90 w-full text-left cursor-pointer">{inner}</button> : <div className="flex items-center gap-2.5">{inner}</div>}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="nx-panel p-3">
          <h3 className="nx-eyebrow flex items-center gap-1.5 mb-2">
            <span className="inline-flex"><Icon name="bag" className="w-3.5 h-3.5" /></span>
            <span>{t.mallsListTitle}</span>
          </h3>
          <ul className="space-y-2 text-xs">
            {destination.malls.map((mall, index) => {
              const img = mall.image ? `/parada/${mall.image.replace(/^\//, '')}` : '';
              const alt = pick(mall.name, lang);
              const inner = (
                <>
                  {img ? <img src={img} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0 border" style={{ borderColor: 'var(--nx-line)' }} loading="lazy" /> : <span className="inline-flex shrink-0"><Icon name="building" className="w-4 h-4" /></span>}
                  <div className="min-w-0 flex-1">
                    <div className="nx-title text-sm font-semibold leading-tight">{alt}</div>
                    <div className="nx-num text-[10px] font-bold mt-0.5" style={{ color: 'var(--nx-accent)' }}>{mall.dist}{img ? ' · Ampliar' : ''}</div>
                  </div>
                </>
              );
              return (
                <li key={`${mall.x}-${mall.y}-${index}`} className="border-b last:border-b-0 pb-2 last:pb-0" style={{ borderColor: 'var(--nx-line)' }}>
                  {img ? <button type="button" onClick={() => setLightbox({ src: img, alt })} className="flex items-center gap-2.5 hover:opacity-90 w-full text-left cursor-pointer">{inner}</button> : <div className="flex items-center gap-2.5">{inner}</div>}
                </li>
              );
            })}
          </ul>

          {destination.pharmacies?.length ? (
            <>
              <h3 className="nx-eyebrow flex items-center gap-1.5 mt-4 mb-2">
                <span className="inline-flex"><Icon name="health" className="w-3.5 h-3.5" /></span>
                <span>{lang === 'en' ? 'Nearby pharmacies' : 'Farmacias cercanas'}</span>
              </h3>
              <ul className="space-y-2 text-xs">
                {destination.pharmacies.map((ph, index) => (
                  <li key={`${ph.name.es}-${index}`} className="border-b last:border-b-0 pb-2 last:pb-0" style={{ borderColor: 'var(--nx-line)' }}>
                    <div className="flex items-start gap-2.5">
                      <span className="inline-flex shrink-0 mt-0.5"><Icon name="health" className="w-4 h-4" /></span>
                      <div className="min-w-0 flex-1">
                        <div className="nx-title text-sm font-semibold leading-tight">{pick(ph.name, lang)}</div>
                        <div className="nx-eyebrow mt-0.5">{ph.dist}{ph.hours ? ` · ${ph.hours}` : ''}</div>
                        {ph.address ? <div className="nx-route-meta mt-0.5">{ph.address}</div> : null}
                        {onPlaceClick ? (
                          <button
                            type="button"
                            className="nx-num mt-1 inline-flex min-h-[44px] items-center rounded-lg px-3 py-2 text-[11px] font-semibold"
                            style={{ color: 'var(--nx-cyan)', background: 'rgba(56, 189, 248, 0.12)' }}
                            onClick={() => {
                              const { lat, lng } = unprojectSvg(ph.x, ph.y);
                              onPlaceClick({
                                id: `pharmacy-${destination.id}-${index}`,
                                name: pick(ph.name, lang),
                                kind: 'pharmacy',
                                lat,
                                lng,
                                address: ph.address,
                                distance_m: parseDistM(ph.dist),
                                url: ph.url,
                              });
                            }}
                          >
                            {lang === 'en' ? 'View on map' : 'Ver en el mapa'}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          {destination.commerce?.length ? (
            <>
              <h3 className="nx-eyebrow flex items-center gap-1.5 mt-4 mb-2">
                <span className="inline-flex"><Icon name="bag" className="w-3.5 h-3.5" /></span>
                <span>{lang === 'en' ? 'Nearby commerce' : 'Comercios cercanos'}</span>
              </h3>
              <ul className="space-y-2 text-xs">
                {destination.commerce.map((c, index) => {
                  const extra = c as typeof c & { x?: number; y?: number };
                  const coords = finiteSvgPoint(extra.x, extra.y) ?? { lat: destination.lat, lng: destination.lng };
                  const distanceM = parseDistM(c.dist);
                  return (
                    <li key={`${c.name.es}-${index}`} className="border-b last:border-b-0 pb-2 last:pb-0" style={{ borderColor: 'var(--nx-line)' }}>
                      <div className="flex items-start gap-2.5">
                        <span className="inline-flex shrink-0 mt-0.5"><Icon name="bag" className="w-4 h-4" /></span>
                        <div className="min-w-0 flex-1">
                          <div className="nx-title text-sm font-semibold leading-tight">{pick(c.name, lang)}</div>
                          <div className="nx-eyebrow mt-0.5">
                            {c.kind}{c.dist ? ` · ${lang === 'en' ? 'Distance' : 'Distancia'}: ${c.dist}` : ''}
                          </div>
                          {c.address ? (
                            <div className="nx-route-meta mt-0.5">
                              <span aria-hidden="true">📍</span> {c.address}
                            </div>
                          ) : null}
                          {onPlaceClick ? (
                            <button
                              type="button"
                              className="nx-num mt-1 inline-flex min-h-[44px] items-center rounded-lg px-3 py-2 text-[11px] font-semibold"
                              style={{ color: 'var(--nx-cyan)', background: 'rgba(56, 189, 248, 0.12)' }}
                              onClick={() => {
                                onPlaceClick({
                                  id: `commerce-${destination.id}-${index}`,
                                  name: pick(c.name, lang),
                                  kind: c.kind || 'Comercio',
                                  lat: coords.lat,
                                  lng: coords.lng,
                                  address: c.address,
                                  distance_m: distanceM,
                                });
                              }}
                            >
                              {lang === 'en' ? 'Draw route on map' : 'Trazar ruta en el mapa'}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
        </div>
      </div>

      {lightbox ? (
        <div className="absolute inset-0 z-[90] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setLightbox(null)} role="dialog" aria-modal="true">
          <button type="button" className="nx-modal-close absolute top-4 right-4 w-11 h-11 text-2xl" onClick={() => setLightbox(null)} aria-label="Cerrar">×</button>
          <img src={lightbox.src} alt={lightbox.alt} loading="eager" decoding="async" className="max-w-full max-h-full rounded-2xl object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
          <div className="nx-num absolute bottom-6 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-black/55 text-white text-sm font-semibold">{lightbox.alt}</div>
        </div>
      ) : null}

      <div className="nx-panel p-3">
        <div className="flex items-center justify-between mb-1.5">
          <h3 className="nx-eyebrow flex items-center gap-1.5">
            <span className="inline-flex">
              <Icon name="radio" className="w-3.5 h-3.5" />
            </span>
            <span>{t.networkTitle}</span>
          </h3>
          <span
            className="nx-num text-[10px] px-2 py-0.5 rounded-full font-semibold"
            style={{ background: 'rgba(255, 196, 107, 0.14)', color: 'var(--nx-amber)' }}
          >
            {t.networkBadge}
          </span>
        </div>
        <p className="nx-route-meta mb-2">{t.networkHelper}</p>
        <div className="flex flex-wrap gap-1.5">
          {NETWORK_TOTEMS.map((totem) => (
            <div
              key={totem.id}
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold"
              style={{ background: 'var(--nx-surface-2)', borderColor: 'var(--nx-line)', color: 'var(--nx-text-2)' }}
            >
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: 'var(--nx-accent)' }} />
              <span>{pick(totem.name, lang)}</span>
              <span className="nx-num opacity-60 text-[10px]">({pick(totem.sector, lang)})</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
