import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useShouldReduceMotion } from '@animate-ui/react/utils/motion';
import { DESTINATIONS, upsertGeocodeDestination, registerDynamicDestination } from '../data/destinations';
import { pick } from '../data/i18n';
import type { Lang } from '../data/types';
import { useUnifiedRouteSearch, fetchConsolidatedRouteDetail, type UnifiedRouteSearchItem } from '../../../shared/geo';

interface Props {
  lang: Lang;
  onOpenDestination: (id: string) => void;
}

function validLatLng(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  const latNum = typeof lat === 'number' ? lat : Number(lat);
  const lngNum = typeof lng === 'number' ? lng : Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return null;
  if (latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180) return null;
  if (latNum === 0 && lngNum === 0) return null;
  return { lat: latNum, lng: lngNum };
}

function coordsFromStop(value: unknown): { lat: number; lng: number } | null {
  if (!value || typeof value !== 'object') return null;
  const stop = value as { lat?: unknown; lng?: unknown };
  return validLatLng(stop.lat, stop.lng);
}

/** Paleta de mando: buscan zonas reales sinajar con el teclado ni con la voz. */
export function CommandPalette({ lang, onOpenDestination }: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const reduce = useShouldReduceMotion();

  const { routes: routeMatches, places: placeMatches, loading: searchLoading, totalCatalog } = useUnifiedRouteSearch(q, { limitRoutes: 8, enabled: open });

  useEffect(() => {
    const abrir = () => setOpen(true);
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === '/' && !/input|textarea/i.test((e.target as HTMLElement)?.tagName || '')) {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('totem:command', abrir);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('totem:command', abrir);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 60);
    else {
      setQ('');
      setSelectingId(null);
      setActiveIdx(0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [q]);

  const staticDests = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase();
    const all = Object.values(DESTINATIONS).map((d) => ({
      id: d.id,
      name: pick(d.name, lang) || d.id,
      desc: pick(d.desc, lang) || ''
    }));
    const filtered = needle ? all.filter((d) => `${d.name} ${d.desc} ${d.id}`.toLocaleLowerCase().includes(needle)) : all;
    return filtered.slice(0, needle ? 6 : 4);
  }, [q, lang]);

  const resultados = useMemo(
    () => [...placeMatches, ...routeMatches, ...staticDests],
    [placeMatches, routeMatches, staticDests]
  );

  const elegir = async (item: UnifiedRouteSearchItem | { id: string; name: string; desc: string }) => {
    if ('kind' in item && item.kind === 'consolidated_route' && item.routeCode) {
      setSelectingId(item.id);
      try {
        const routeWithStops = item as UnifiedRouteSearchItem & {
          firstStop?: { lat?: unknown; lng?: unknown };
          stops?: Array<{ lat?: unknown; lng?: unknown }>;
        };
        const detail = await fetchConsolidatedRouteDetail(item.routeCode);
        let lat = 10.488;
        let lng = -66.852;
        const firstStopCoords = coordsFromStop(routeWithStops.firstStop);
        const routeStopCoords = coordsFromStop(routeWithStops.stops?.[0]);
        const detailStopCoords = coordsFromStop(detail?.stops?.[0]);
        if (firstStopCoords) {
          lat = firstStopCoords.lat;
          lng = firstStopCoords.lng;
        } else if (routeStopCoords) {
          lat = routeStopCoords.lat;
          lng = routeStopCoords.lng;
        } else if (detailStopCoords) {
          lat = detailStopCoords.lat;
          lng = detailStopCoords.lng;
        } else {
          const coords = detail?.geojson?.coordinates || item.geoRoute?.geojson?.coordinates;
          if (Array.isArray(coords) && coords.length > 0) {
            const firstCoord = coords[0];
            if (Array.isArray(firstCoord)) {
              const pt = Array.isArray(firstCoord[0]) ? firstCoord[0] : firstCoord;
              const point = validLatLng(pt[1], pt[0]);
              if (point) {
                lat = point.lat;
                lng = point.lng;
              }
            }
          }
        }
        const created = registerDynamicDestination({
          id: `route_${item.routeCode}`,
          name: `${item.code || item.routeCode}: ${item.name}`,
          lat,
          lng,
          desc: item.sub,
          lineColor: item.color || '#2563EB',
          geojson: detail?.geojson || item.geoRoute?.geojson
        });
        setOpen(false);
        setSelectingId(null);
        onOpenDestination(created.id);
      } catch (err) {
        console.warn('Failed to load consolidated route detail:', err);
        setSelectingId(null);
      }
      return;
    }

    if ('kind' in item && item.kind === 'place') {
      const placeCoords = validLatLng(item.lat, item.lng);
      if (placeCoords) {
        const created = upsertGeocodeDestination({
          id: item.id,
          name: item.name,
          lat: placeCoords.lat,
          lng: placeCoords.lng,
          description: item.sub,
          geojson: item.geojson
        });
        setOpen(false);
        onOpenDestination(created.id);
        return;
      }
    }

    setOpen(false);
    onOpenDestination(item.id);
  };

  const onClose = () => setOpen(false);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="nx-cmd-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.16 }}
          onClick={() => setOpen(false)}
        >
          <motion.div
            className="nx-cmd-dialog nx-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Buscar destino"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 280, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="nx-cmd-head">
              <span className="nx-eyebrow">Ir a</span>
              <button type="button" onClick={() => setOpen(false)} aria-label="Cerrar">×</button>
            </div>
            <div className="nx-cmd-input-row">
              <span aria-hidden="true">⌕</span>
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (resultados.length > 0) setActiveIdx((i) => (i + 1) % resultados.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (resultados.length > 0) setActiveIdx((i) => (i - 1 + resultados.length) % resultados.length);
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const chosen = resultados[activeIdx] || resultados[0];
                    if (chosen) void elegir(chosen);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    onClose();
                  }
                }}
                placeholder="Buscar cualquier lugar, parada o ruta…"
                aria-label="Buscar destino"
              />
              <span className="nx-command-key">ESC</span>
            </div>
            <div className="nx-cmd-results" role="listbox">
              {searchLoading && (
                <div style={{ padding: '16px', textAlign: 'center', opacity: 0.7, fontSize: '13px' }}>
                  Buscando ubicaciones y direcciones en Caracas…
                </div>
              )}
              {placeMatches.length > 0 && (
                <div className="nx-cmd-section">
                  <div className="nx-cmd-section-title" style={{ padding: '6px 12px', fontSize: '11px', textTransform: 'uppercase', opacity: 0.7, fontWeight: 600 }}>
                    Ubicaciones y paradas en Caracas
                  </div>
                  {placeMatches.map((item, i) => (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={activeIdx === i}
                      onClick={() => elegir(item)}
                      style={{ minHeight: 48, backgroundColor: activeIdx === i ? 'rgba(56, 189, 248, 0.14)' : undefined }}
                    >
                      <span className="nx-cmd-pin" aria-hidden="true">↗</span>
                      <span>
                        <strong>{item.name}</strong>
                        <small>{item.sub}</small>
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {routeMatches.length > 0 && (
                <div className="nx-cmd-section">
                  <div className="nx-cmd-section-title" style={{ padding: '6px 12px', fontSize: '11px', textTransform: 'uppercase', opacity: 0.7, fontWeight: 600 }}>
                    Rutas consolidadas de Caracas ({totalCatalog || routeMatches.length})
                  </div>
                  {routeMatches.map((item, i) => {
                    const pillColor = item.color || '#2563EB';
                    const codeLabel = item.code || item.routeCode;
                    const isLoadingThis = selectingId === item.id;
                    const itemIdx = placeMatches.length + i;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={activeIdx === itemIdx}
                        disabled={isLoadingThis}
                        onClick={() => elegir(item)}
                        style={{ minHeight: 48, display: 'flex', alignItems: 'center', gap: 10, backgroundColor: activeIdx === itemIdx ? 'rgba(56, 189, 248, 0.14)' : undefined }}
                      >
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '2px 8px',
                            borderRadius: '9999px',
                            backgroundColor: pillColor,
                            color: '#fff',
                            fontSize: '11px',
                            fontWeight: 700,
                            minWidth: 36,
                            flexShrink: 0
                          }}
                        >
                          {codeLabel}
                        </span>
                        <span style={{ flex: 1, textAlign: 'left' }}>
                          <strong>{item.name}</strong>
                          <small>{item.sub}</small>
                        </span>
                        {isLoadingThis && <span style={{ fontSize: '12px', opacity: 0.7 }}>Cargando...</span>}
                      </button>
                    );
                  })}
                </div>
              )}

              {staticDests.length > 0 && (
                <div className="nx-cmd-section">
                  <div className="nx-cmd-section-title" style={{ padding: '6px 12px', fontSize: '11px', textTransform: 'uppercase', opacity: 0.7, fontWeight: 600 }}>
                    Zonas del tótem
                  </div>
                  {staticDests.map((item, i) => {
                    const itemIdx = placeMatches.length + routeMatches.length + i;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={activeIdx === itemIdx}
                        onClick={() => elegir(item)}
                        style={{ minHeight: 48, backgroundColor: activeIdx === itemIdx ? 'rgba(56, 189, 248, 0.14)' : undefined }}
                      >
                        <span className="nx-cmd-pin" aria-hidden="true">↗</span>
                        <span>
                          <strong>{item.name}</strong>
                          <small>{item.desc}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {placeMatches.length === 0 && routeMatches.length === 0 && staticDests.length === 0 && (
                <p className="nx-cmd-empty" style={{ padding: '16px', textAlign: 'center', opacity: 0.7 }}>
                  {searchLoading ? 'Buscando...' : 'No hay zonas verificadas con ese nombre.'}
                </p>
              )}
            </div>
            <div className="nx-cmd-foot">
              <span>Catálogo unificado · {totalCatalog} rutas</span>
              <button type="button" onClick={() => { setOpen(false); document.dispatchEvent(new CustomEvent('totem:laura:control', { detail: { payload: 'open' } })); }}>
                Preguntarle a Laura →
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
