import React, { useState, useEffect, useMemo } from 'react';
import {
  LocateFixed,
  MapPin,
  Navigation,
  Bus,
  Footprints,
  X,
  Search,
  Radio,
  CheckCircle2,
  Clock
} from 'lucide-react';
import { fetchGeocode, normSearch, parseCoordsInput } from '../../../shared/geo';

function fmtWalk(m) {
  if (m == null || Number.isNaN(Number(m))) return '0 m';
  return m >= 1000
    ? `${(m / 1000).toFixed(1).replace('.', ',')} km`
    : `${Math.round(m || 0)} m`;
}

export default function TripPlannerPanel({
  userLocation,
  onRefreshUserGps,
  customOrigin,
  setCustomOrigin,
  pickedLocation,
  nearestState,
  matches = [],
  activeNearest,
  liveUnits = [],
  onLocateAndGuide,
  onClearNearest,
  onSelectNearestMatch,
  pickupRequest,
  onRequestPickup,
  onCancelPickup,
  consolidatedMeta,
  toast
}) {
  const [destQuery, setDestQuery] = useState('');
  const [destResults, setDestResults] = useState([]);
  const [destLoading, setDestLoading] = useState(false);
  const [destOpen, setDestOpen] = useState(false);

  const [showOriginSearch, setShowOriginSearch] = useState(false);
  const [originQuery, setOriginQuery] = useState('');
  const [originResults, setOriginResults] = useState([]);
  const [originLoading, setOriginLoading] = useState(false);
  const [originOpen, setOriginOpen] = useState(false);

  // Effective Origin calculation
  const effectiveOrigin = useMemo(() => {
    if (customOrigin) return customOrigin;
    if (userLocation && Number.isFinite(userLocation.lat) && Number.isFinite(userLocation.lng)) {
      return {
        lat: userLocation.lat,
        lng: userLocation.lng,
        label: userLocation.label || 'Mi ubicación actual (GPS)',
        accuracy: userLocation.accuracy
      };
    }
    return null;
  }, [customOrigin, userLocation]);

  // Destination debounce search
  useEffect(() => {
    const q = destQuery.trim();
    if (!q || q.length < 2) {
      setDestResults([]);
      setDestLoading(false);
      return;
    }

    // Check if input is direct coordinates
    const parsedCoords = parseCoordsInput(q);
    if (parsedCoords) {
      setDestResults([
        {
          id: 'coords-dest',
          name: `Coordenadas: ${parsedCoords.lat.toFixed(5)}, ${parsedCoords.lng.toFixed(5)}`,
          lat: parsedCoords.lat,
          lng: parsedCoords.lng,
          kind: 'coords'
        }
      ]);
      setDestLoading(false);
      return;
    }

    setDestLoading(true);
    const timer = setTimeout(async () => {
      try {
        const list = await fetchGeocode(q);
        setDestResults(Array.isArray(list) ? list : []);
      } catch (err) {
        console.error('TripPlannerPanel geocode dest error:', err);
        setDestResults([]);
      } finally {
        setDestLoading(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [destQuery]);

  // Origin debounce search
  useEffect(() => {
    const q = originQuery.trim();
    if (!q || q.length < 2) {
      setOriginResults([]);
      setOriginLoading(false);
      return;
    }

    const parsedCoords = parseCoordsInput(q);
    if (parsedCoords) {
      setOriginResults([
        {
          id: 'coords-origin',
          name: `Coordenadas: ${parsedCoords.lat.toFixed(5)}, ${parsedCoords.lng.toFixed(5)}`,
          lat: parsedCoords.lat,
          lng: parsedCoords.lng,
          kind: 'coords'
        }
      ]);
      setOriginLoading(false);
      return;
    }

    setOriginLoading(true);
    const timer = setTimeout(async () => {
      try {
        const list = await fetchGeocode(q);
        setOriginResults(Array.isArray(list) ? list : []);
      } catch (err) {
        console.error('TripPlannerPanel geocode origin error:', err);
        setOriginResults([]);
      } finally {
        setOriginLoading(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [originQuery]);

  const handleSelectDestItem = (item) => {
    if (!item || !Number.isFinite(item.lat) || !Number.isFinite(item.lng)) return;
    setDestQuery(item.name || item.address || 'Destino seleccionado');
    setDestOpen(false);
    onLocateAndGuide?.(item.lat, item.lng, item.name || item.address || 'Destino', effectiveOrigin);
  };

  const handleDestKeyDown = (e) => {
    if (e.key === 'Enter') {
      const parsedCoords = parseCoordsInput(destQuery);
      if (parsedCoords) {
        setDestOpen(false);
        onLocateAndGuide?.(parsedCoords.lat, parsedCoords.lng, `Coordenadas: ${parsedCoords.lat.toFixed(4)}, ${parsedCoords.lng.toFixed(4)}`, effectiveOrigin);
        return;
      }
      if (destResults.length > 0) {
        handleSelectDestItem(destResults[0]);
      }
    }
  };

  const handleSelectOriginItem = (item) => {
    if (!item || !Number.isFinite(item.lat) || !Number.isFinite(item.lng)) return;
    setCustomOrigin({
      lat: item.lat,
      lng: item.lng,
      label: item.name || item.address || 'Origen personalizado'
    });
    setShowOriginSearch(false);
    setOriginQuery('');
    setOriginOpen(false);
  };

  // Assigned unit lookup
  const assignedUnit = useMemo(() => {
    if (!activeNearest || !Array.isArray(liveUnits) || liveUnits.length === 0) return null;
    const rCodeNorm = normSearch(activeNearest.route_code || '');
    const rRefNorm = activeNearest.ref && activeNearest.ref.length >= 2 ? normSearch(activeNearest.ref) : '';
    const rNameNorm = normSearch(activeNearest.name || '');

    return liveUnits.find((u) => {
      const uRouteNorm = normSearch(u.route_name || u.route_code || u.route || u.linea || '');
      if (!uRouteNorm) return false;
      return (
        (rCodeNorm && (uRouteNorm.includes(rCodeNorm) || rCodeNorm.includes(uRouteNorm))) ||
        (rRefNorm && (uRouteNorm.includes(rRefNorm) || rRefNorm.includes(uRouteNorm))) ||
        (rNameNorm && (uRouteNorm.includes(rNameNorm) || rNameNorm.includes(uRouteNorm)))
      );
    }) || null;
  }, [activeNearest, liveUnits]);

  const isAlreadyRequested = useMemo(() => {
    if (!pickupRequest || !assignedUnit) return false;
    return pickupRequest.unit_id === assignedUnit.unit_id || pickupRequest.unitId === assignedUnit.unit_id;
  }, [pickupRequest, assignedUnit]);

  return (
    <div className="card trip-planner-panel" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px', position: 'relative', zIndex: 40 }}>
      {/* 1. Bloque Origen y Destino reales */}
      <div className="trip-planner-header" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Navigation size={18} className="text-primary" />
            <span className="lbl" style={{ fontWeight: 600, fontSize: '15px' }}>Planificador de Viaje</span>
          </div>
          <button
            className="btn-ghost"
            style={{ fontSize: '13px', padding: '4px 8px', display: 'flex', alignItems: 'center', gap: '4px' }}
            onClick={() => {
              setCustomOrigin(null);
              onRefreshUserGps?.();
              toast?.('Actualizando ubicación GPS exacta…');
            }}
          >
            <LocateFixed size={14} />
            Actualizar GPS
          </button>
        </div>

        {/* Origen Box */}
        <div style={{ background: 'var(--card2)', padding: '10px 12px', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span className="chip" style={{ background: 'rgba(79, 70, 229, 0.15)', color: 'var(--brand)', padding: '2px 6px', borderRadius: '4px', fontSize: '11px', fontWeight: 600 }}>ORIGEN</span>
              <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--ink)' }}>
                {customOrigin ? customOrigin.label : (effectiveOrigin ? effectiveOrigin.label : 'Ubicación GPS no disponible')}
              </span>
            </div>
            <button
              className="btn-ghost"
              style={{ fontSize: '12px', color: 'var(--brand)', padding: '2px 6px' }}
              onClick={() => {
                if (customOrigin) {
                  setCustomOrigin(null);
                } else {
                  setShowOriginSearch(!showOriginSearch);
                }
              }}
            >
              {customOrigin ? 'Usar GPS' : (showOriginSearch ? 'Cerrar búsqueda' : 'Cambiar origen')}
            </button>
          </div>

          {!customOrigin && effectiveOrigin?.accuracy && (
            <span style={{ fontSize: '11px', color: 'var(--muted)' }}>
              Tu ubicación actual · precisión ±{Math.round(effectiveOrigin.accuracy)}m
            </span>
          )}

          {showOriginSearch && (
            <div style={{ position: 'relative', marginTop: '4px' }}>
              <div style={{ display: 'flex', alignItems: 'center', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '6px', padding: '4px 8px' }}>
                <Search size={14} style={{ opacity: 0.5, marginRight: '6px', color: 'var(--muted)' }} />
                <input
                  type="text"
                  placeholder="Busca calle o lugar de origen..."
                  value={originQuery}
                  onChange={(e) => {
                    setOriginQuery(e.target.value);
                    setOriginOpen(true);
                  }}
                  style={{ border: 'none', outline: 'none', background: 'transparent', width: '100%', fontSize: '13px', color: 'var(--ink)' }}
                />
                {originQuery && (
                  <X size={14} style={{ cursor: 'pointer', opacity: 0.5, color: 'var(--muted)' }} onClick={() => setOriginQuery('')} />
                )}
              </div>
              {originOpen && originResults.length > 0 && (
                <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '6px', marginTop: '4px', zIndex: 20, maxHeight: '160px', overflowY: 'auto', boxShadow: '0 4px 12px rgba(0,0,0,0.2)' }}>
                  {originResults.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => handleSelectOriginItem(item)}
                      style={{ width: '100%', textAlign: 'left', border: 'none', background: 'transparent', padding: '8px 10px', fontSize: '12px', cursor: 'pointer', borderBottom: '1px solid var(--line)' }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'var(--card2)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                      <div style={{ fontWeight: 500, color: 'var(--ink)' }}>{item.name}</div>
                      {item.address && <div style={{ fontSize: '11px', color: 'var(--muted)' }}>{item.address}</div>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Destino Box */}
        <div style={{ position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '8px', padding: '8px 12px', gap: '8px' }}>
            <MapPin size={18} className="text-danger" style={{ color: '#ef4444' }} />
            <input
              type="text"
              placeholder="Busca calle, esquina, urbanización o lugar en Caracas…"
              value={destQuery}
              onChange={(e) => {
                setDestQuery(e.target.value);
                setDestOpen(true);
              }}
              onKeyDown={handleDestKeyDown}
              style={{ border: 'none', outline: 'none', background: 'transparent', width: '100%', fontSize: '14px', color: 'var(--ink)' }}
            />
            {destQuery && (
              <X
                size={16}
                style={{ cursor: 'pointer', opacity: 0.6, color: 'var(--muted)' }}
                onClick={() => {
                  setDestQuery('');
                  setDestResults([]);
                  onClearNearest?.();
                }}
              />
            )}
          </div>

          {destOpen && (destLoading || destResults.length > 0) && (
            <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '8px', marginTop: '4px', zIndex: 30, maxHeight: '220px', overflowY: 'auto', boxShadow: '0 6px 16px rgba(0,0,0,0.2)' }}>
              {destLoading && (
                <div style={{ padding: '10px 12px', fontSize: '13px', color: 'var(--muted)' }}>Buscando destinos...</div>
              )}
              {!destLoading && destResults.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => handleSelectDestItem(item)}
                  style={{ width: '100%', textAlign: 'left', border: 'none', background: 'transparent', padding: '10px 12px', fontSize: '13px', cursor: 'pointer', borderBottom: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: '2px' }}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'var(--card2)'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                >
                  <div style={{ fontWeight: 600, color: 'var(--ink)' }}>{item.name}</div>
                  {item.address && <div style={{ fontSize: '12px', color: 'var(--muted)' }}>{item.address}</div>}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 2. Si pickedLocation */}
      {pickedLocation && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', borderTop: '1px solid var(--border, #e5e7eb)', paddingTop: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span className="chip" style={{ background: '#fee2e2', color: '#dc2626', padding: '2px 6px', borderRadius: '4px', fontSize: '11px', fontWeight: 600 }}>DESTINO</span>
              <span style={{ fontSize: '13px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '220px' }}>
                {pickedLocation.label || `${pickedLocation.lat.toFixed(4)}, ${pickedLocation.lng.toFixed(4)}`}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: 'var(--muted)' }}>
                {consolidatedMeta?.total_rutas || matches.length} rutas evaluadas
              </span>
              <button
                className="btn-ghost"
                style={{ fontSize: '12px', padding: '2px 6px' }}
                onClick={() => {
                  setDestQuery('');
                  onClearNearest?.();
                }}
              >
                Limpiar
              </button>
            </div>
          </div>

          {nearestState?.loading && (
            <div style={{ textAlign: 'center', padding: '20px', fontSize: '13px', color: 'var(--text-secondary)' }}>
              Calculando rutas y paradas cercanas...
            </div>
          )}

          {nearestState?.error && (
            <div style={{ padding: '10px 12px', background: '#fee2e2', color: '#b91c1c', borderRadius: '6px', fontSize: '13px' }}>
              Error al calcular rutas: {nearestState.error}
            </div>
          )}

          {!nearestState?.loading && activeNearest && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {/* Encabezado de la ruta seleccionada */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--card-bg, #fff)', border: '1px solid var(--border, #e5e7eb)', borderRadius: '8px', padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="chip" style={{ background: activeNearest.color || 'var(--brand, #4f46e5)', color: '#fff', padding: '4px 8px', borderRadius: '6px', fontSize: '13px', fontWeight: 700 }}>
                    {activeNearest.ref || activeNearest.route_code}
                  </span>
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 600 }}>{activeNearest.name}</div>
                    {activeNearest.operadora && (
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{activeNearest.operadora}</div>
                    )}
                  </div>
                </div>
                <Bus size={20} style={{ color: activeNearest.color || 'var(--brand, #4f46e5)' }} />
              </div>

              {/* Resumen en 3 bloques */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                {/* 1. Caminata abordaje */}
                <div style={{ background: 'var(--card2)', padding: '8px', borderRadius: '6px', display: 'flex', flexDirection: 'column', gap: '2px', alignItems: 'center', textAlign: 'center' }}>
                  <Footprints size={14} className="text-secondary" />
                  <span style={{ fontSize: '10px', color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 600 }}>Abordaje</span>
                  <span style={{ fontSize: '12px', fontWeight: 600 }}>{fmtWalk(activeNearest.boarding?.walk_leg?.distance_m ?? activeNearest.boarding?.stop?.distance_m ?? 0)}</span>
                  <span style={{ fontSize: '10px', color: 'var(--muted)' }}>~{activeNearest.boarding?.walk_leg?.duration_min ?? 1} min</span>
                </div>

                {/* 2. Tramo en ruta */}
                <div style={{ background: 'var(--bg-muted, #f9fafb)', padding: '8px', borderRadius: '6px', display: 'flex', flexDirection: 'column', gap: '2px', alignItems: 'center', textAlign: 'center' }}>
                  <Bus size={14} className="text-secondary" />
                  <span style={{ fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>En ruta</span>
                  <span style={{ fontSize: '12px', fontWeight: 600 }}>
                    {activeNearest.segment?.distance_m ? `${(activeNearest.segment.distance_m / 1000).toFixed(1).replace('.', ',')} km` : '—'}
                  </span>
                  <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>
                    ~{activeNearest.segment?.duration_min || 10} min ({activeNearest.segment?.stops?.length || 0} paradas)
                  </span>
                </div>

                {/* 3. Caminata destino */}
                <div style={{ background: 'var(--bg-muted, #f9fafb)', padding: '8px', borderRadius: '6px', display: 'flex', flexDirection: 'column', gap: '2px', alignItems: 'center', textAlign: 'center' }}>
                  <MapPin size={14} className="text-secondary" />
                  <span style={{ fontSize: '10px', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Destino</span>
                  <span style={{ fontSize: '12px', fontWeight: 600 }}>{fmtWalk(activeNearest.walk_leg?.distance_m || 0)}</span>
                  <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>~{activeNearest.walk_leg?.duration_min || 2} min</span>
                </div>
              </div>

              {/* Botón Pedir unidad de transporte */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {assignedUnit ? (
                  isAlreadyRequested ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#dcfce7', color: '#15803d', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', fontWeight: 600 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <CheckCircle2 size={18} />
                          <span>Unidad {assignedUnit.unit_id} solicitada</span>
                        </div>
                        <Clock size={16} />
                      </div>
                      <button
                        className="btn-ghost"
                        style={{ border: '1px solid #ef4444', color: '#ef4444', padding: '8px', borderRadius: '8px', fontSize: '13px', fontWeight: 600 }}
                        onClick={() => onCancelPickup?.(assignedUnit, activeNearest)}
                      >
                        Cancelar solicitud
                      </button>
                    </div>
                  ) : (
                    <button
                      className="btn-brand"
                      style={{ background: 'var(--brand, #4f46e5)', color: '#fff', padding: '10px 16px', borderRadius: '8px', fontWeight: 600, fontSize: '14px', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                      onClick={() => onRequestPickup?.(assignedUnit, activeNearest, activeNearest.boarding?.stop || activeNearest.nearest_stop)}
                    >
                      <Radio size={16} />
                      Pedir unidad de transporte ({assignedUnit.unit_id})
                    </button>
                  )
                ) : (
                  <button
                    disabled
                    className="btn-ghost"
                    style={{ opacity: 0.6, cursor: 'not-allowed', padding: '10px 16px', borderRadius: '8px', fontWeight: 600, fontSize: '13px', textAlign: 'center', border: '1px solid var(--border, #d1d5db)' }}
                  >
                    Pedir unidad de transporte (Sin unidades GPS activas asignadas a esta ruta en este momento)
                  </button>
                )}
              </div>

              {/* Paradas del tramo recorrido (activeNearest.segment?.stops) */}
              {activeNearest.segment?.stops && activeNearest.segment.stops.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', background: 'var(--bg-muted, #f9fafb)', padding: '10px 12px', borderRadius: '8px' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                    Paradas del tramo ({activeNearest.segment.stops.length})
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', position: 'relative', paddingLeft: '16px', borderLeft: '2px solid var(--brand, #4f46e5)', marginLeft: '6px', marginTop: '4px' }}>
                    {activeNearest.segment.stops.map((st, idx) => {
                      const isBoard = st.role === 'board' || idx === 0;
                      const isAlight = st.role === 'alight' || idx === activeNearest.segment.stops.length - 1;
                      return (
                        <div key={idx} style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <div style={{ position: 'absolute', left: '-21px', top: '2px', width: '10px', height: '10px', borderRadius: '50%', background: isBoard ? '#10b981' : (isAlight ? '#ef4444' : 'var(--brand, #4f46e5)'), border: '2px solid #fff' }} />
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '12px', fontWeight: 600 }}>{st.nombre || st.name || 'Parada'}</span>
                            {isBoard && <span className="chip" style={{ background: '#dcfce7', color: '#15803d', fontSize: '9px', padding: '1px 4px', borderRadius: '3px', fontWeight: 700 }}>[SUBES]</span>}
                            {isAlight && <span className="chip" style={{ background: '#fee2e2', color: '#dc2626', fontSize: '9px', padding: '1px 4px', borderRadius: '3px', fontWeight: 700 }}>[BAJAS]</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Otras rutas cercanas (matches.length > 1) */}
              {matches.length > 1 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase' }}>
                    Otras rutas cercanas ({matches.length - 1})
                  </span>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {matches
                      .filter((m) => (m.route_code || m.ref) !== (activeNearest.route_code || activeNearest.ref))
                      .map((altRoute, idx) => {
                        const origIdx = matches.indexOf(altRoute);
                        return (
                          <button
                            key={idx}
                            className="btn-ghost"
                            style={{ border: '1px solid var(--line)', padding: '6px 10px', borderRadius: '6px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}
                            onClick={() => onSelectNearestMatch?.(origIdx)}
                          >
                            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: altRoute.color || 'var(--brand)' }} />
                            <span style={{ fontWeight: 600 }}>{altRoute.ref || altRoute.route_code}</span>
                            <span style={{ color: 'var(--muted)', fontSize: '11px' }}>({fmtWalk(altRoute.boarding?.walk_leg?.distance_m ?? altRoute.boarding?.stop?.distance_m ?? altRoute.distance_m ?? 0)})</span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
