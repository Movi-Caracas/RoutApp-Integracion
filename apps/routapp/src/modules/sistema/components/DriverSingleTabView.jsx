import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Bus, Users, RefreshCw, Minus, RotateCcw, Navigation, Wifi, WifiOff, Smartphone } from 'lucide-react';
import GpsBlePanel from './GpsBlePanel.jsx';
import QrHidValidator from './QrHidValidator.jsx';

export default function DriverSingleTabView({
  driver,
  online,
  liveUnits = [],
  consolidatedRoutes = [],
  refreshLiveGps,
  toast,
  mobile = false,
  onBackPassenger,
  mapSlot,
  banners
}) {
  const [unitId, setUnitId] = useState('U-01');
  const [routeCode, setRouteCode] = useState('R1');
  const [aforo, setAforo] = useState({ loading: true, error: null, data: null });
  const [busyAction, setBusyAction] = useState(false);

  const unitOptions = useMemo(() => {
    const base = ['U-01', 'R1-07'];
    const live = Array.isArray(liveUnits) ? liveUnits.map(u => u && u.unit_id).filter(Boolean) : [];
    return Array.from(new Set([...base, ...live]));
  }, [liveUnits]);

  const routeOptions = useMemo(() => {
    const base = ['R1', 'R2', 'R3', 'R4', 'R5'];
    const routes = Array.isArray(consolidatedRoutes)
      ? consolidatedRoutes.slice(0, 40).map(r => r && (r.route_code || r.ref)).filter(Boolean)
      : [];
    return Array.from(new Set([...base, ...routes]));
  }, [consolidatedRoutes]);

  const selectedLiveUnit = useMemo(() => {
    return (liveUnits || []).find(u => u && u.unit_id === unitId) || null;
  }, [liveUnits, unitId]);

  const fetchAforo = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/unidades/${encodeURIComponent(unitId)}/aforo`, {
        credentials: 'include'
      });
      if (!res.ok) {
        throw new Error(`Error HTTP: ${res.status}`);
      }
      const json = await res.json();
      setAforo({ loading: false, error: null, data: json });
    } catch (err) {
      setAforo(prev => ({
        ...prev,
        loading: false,
        error: err.message || 'Error al consultar aforo'
      }));
    }
  }, [unitId]);

  useEffect(() => {
    fetchAforo();
    const interval = setInterval(() => {
      fetchAforo();
    }, 10000);
    return () => clearInterval(interval);
  }, [fetchAforo]);

  const handleConfirmDescent = async () => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const res = await fetch(`/api/v1/unidades/${encodeURIComponent(unitId)}/confirmar-descenso`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ cantidad: 1 })
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ocupacion) {
        setAforo(prev => ({
          ...prev,
          data: json.ocupacion
        }));
        toast?.('Descenso confirmado (-1 pasajero)', 'ok');
      } else {
        throw new Error(json?.message || 'No se pudo confirmar el descenso');
      }
    } catch (err) {
      toast?.(err.message || 'Error al registrar descenso', 'bad');
    } finally {
      setBusyAction(false);
    }
  };

  const handleFinishCycle = async () => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const res = await fetch(`/api/v1/unidades/${encodeURIComponent(unitId)}/finalizar-ciclo`, {
        method: 'POST',
        credentials: 'include'
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ocupacion) {
        setAforo(prev => ({
          ...prev,
          data: json.ocupacion
        }));
        toast?.('Ciclo finalizado · aforo recalibrado a 0', 'ok');
      } else {
        throw new Error(json?.message || 'No se pudo finalizar el ciclo');
      }
    } catch (err) {
      toast?.(err.message || 'Error al finalizar ciclo', 'bad');
    } finally {
      setBusyAction(false);
    }
  };

  const handleQrValidated = useCallback(
    (res) => {
      if (res && res.ok) {
        fetchAforo();
        refreshLiveGps?.();
        const passengerName = (res.payload && res.payload.n) || 'Pasajero';
        const offlineSuffix = res.offline ? ' (offline)' : '';
        toast?.(`QR HID aprobado: ${passengerName}${offlineSuffix}`, 'ok');
      } else if (res && res.status === 'duplicate') {
        toast?.('PASE YA VALIDADO RECIENTEMENTE', 'bad');
      }
    },
    [fetchAforo, refreshLiveGps, toast]
  );

  const aforoData = aforo.data || {};
  const aforoActual = aforoData.aforo_actual ?? aforoData.actual ?? aforoData.pasajeros_actuales ?? '—';
  const capacidadTotal = aforoData.capacidad_total ?? aforoData.capacidad ?? '—';
  const puestosDisponibles = aforoData.puestos_disponibles ?? aforoData.disponibles ?? (typeof capacidadTotal === 'number' && typeof aforoActual === 'number' ? capacidadTotal - aforoActual : '—');
  const prioOcupados = aforoData.cupos_prioritarios_ocupados ?? aforoData.prioritarios_ocupados ?? aforoData.prio_ocupados ?? '—';
  const cupoPrio = aforoData.cupo_prioritario ?? aforoData.cupo_prio ?? '—';
  
  let pct = 0;
  if (typeof aforoActual === 'number' && typeof capacidadTotal === 'number' && capacidadTotal > 0) {
    pct = Math.min(100, Math.max(0, (aforoActual / capacidadTotal) * 100));
  }

  const estadoPublico = aforoData.estado_publico || 'AFORO_BAJO';
  let badgeClass = 'soft-ok';
  if (estadoPublico === 'AFORO_MEDIO') badgeClass = 'soft-warn';
  else if (estadoPublico !== 'AFORO_BAJO') badgeClass = 'soft-bad';

  return (
    <div className="grid gap-4 w-full min-w-0">
      {mobile && (
        <header className="native-top flex items-center justify-between p-3 card">
          <div className="flex items-center gap-2">
            <Bus className="w-5 h-5 text-brand" />
            <div>
              <div className="font-semibold text-sm">Unidad {unitId} · {routeCode}</div>
              <div className="text-xs opacity-75">
                {driver?.name || 'Conductor'} {driver?.turno ? `· ${driver.turno}` : ''}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`chip flex items-center gap-1 text-xs ${online ? 'soft-ok' : 'soft-bad'}`}>
              {online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {online ? 'Online' : 'Offline'}
            </span>
            {onBackPassenger && (
              <button
                type="button"
                onClick={onBackPassenger}
                className="btn-ghost p-2"
                aria-label="Volver a la app del pasajero"
                title="Volver a la app del pasajero"
              >
                <Smartphone className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>
      )}

      {banners}

      <section className="card p-4 md:p-5 grid gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="lbl">Operación en vivo · Unidad y Aforo Real</div>
            <h2 className="text-lg font-bold flex items-center gap-2 mt-0.5">
              {driver?.name || 'Conductor'}
              {driver?.turno && <span className="text-xs font-normal opacity-75">({driver.turno})</span>}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={unitId}
              onChange={e => setUnitId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border text-sm bg-card2 border-line text-ink"
            >
              {unitOptions.map(u => (
                <option key={u} value={u}>Unidad {u}</option>
              ))}
            </select>
            <select
              value={routeCode}
              onChange={e => setRouteCode(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border text-sm bg-card2 border-line text-ink"
            >
              {routeOptions.map(r => (
                <option key={r} value={r}>Ruta {r}</option>
              ))}
            </select>
            <span className={`chip ${online ? 'soft-ok' : 'soft-bad'}`}>
              {online ? '4G · En línea' : 'Sin señal · Offline'}
            </span>
            <span className={`chip ${badgeClass}`}>
              {estadoPublico}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5">
            <div className="text-xs opacity-75 flex items-center gap-1">
              <Users className="w-4 h-4 text-brand" />
              <span>Aforo Actual</span>
            </div>
            <div className="text-base font-bold mt-0.5">{aforoActual} / {capacidadTotal} pax</div>
          </div>
          <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5">
            <div className="text-xs opacity-75">Disponibles</div>
            <div className="text-base font-bold">{puestosDisponibles}</div>
          </div>
          <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5 col-span-2 sm:col-span-2">
            <div className="text-xs opacity-75">Prioritarios</div>
            <div className="text-base font-bold">{prioOcupados} / {cupoPrio} prioritarios</div>
          </div>
        </div>

        <div className="meter w-full bg-black/10 dark:bg-white/10 h-2.5 rounded-full overflow-hidden relative">
          <b
            className="block h-full transition-all duration-300"
            style={{ width: `${pct}%`, background: 'var(--brand)' }}
          />
        </div>

        {aforo.error && (
          <div className="text-xs text-red-500 font-medium">
            Advertencia: {aforo.error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleConfirmDescent}
            disabled={busyAction || (typeof aforoActual === 'number' && aforoActual <= 0)}
            className="btn-ghost flex items-center gap-1.5 text-sm py-2 px-3 disabled:opacity-50"
          >
            <Minus className="w-4 h-4" />
            Confirmar descenso (-1)
          </button>
          <button
            type="button"
            onClick={handleFinishCycle}
            disabled={busyAction}
            className="btn-ghost flex items-center gap-1.5 text-sm py-2 px-3 disabled:opacity-50"
          >
            <RotateCcw className="w-4 h-4" />
            Finalizar ciclo
          </button>
          <button
            type="button"
            onClick={fetchAforo}
            disabled={aforo.loading}
            className="btn-brand flex items-center gap-1.5 text-sm py-2 px-3 ml-auto disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${aforo.loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <QrHidValidator unitId={unitId} routeId={routeCode} onValidated={handleQrValidated} />
        <GpsBlePanel unitId={unitId} routeName={routeCode} onLiveFix={refreshLiveGps} />
      </div>

      <section className="card p-4 md:p-5 grid gap-3 min-w-0">
        <div className="flex items-center justify-between">
          <div className="lbl flex items-center gap-2">
            <Navigation className="w-4 h-4 text-brand" />
            Mapa y Telemetría GPS en Vivo
          </div>
        </div>

        {selectedLiveUnit ? (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm">
            <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5">
              <div className="text-xs opacity-75">Latitud</div>
              <div className="font-semibold">{typeof selectedLiveUnit.lat === 'number' ? selectedLiveUnit.lat.toFixed(5) : '—'}</div>
            </div>
            <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5">
              <div className="text-xs opacity-75">Longitud</div>
              <div className="font-semibold">{typeof selectedLiveUnit.lon === 'number' ? selectedLiveUnit.lon.toFixed(5) : '—'}</div>
            </div>
            <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5">
              <div className="text-xs opacity-75">Velocidad</div>
              <div className="font-semibold">{selectedLiveUnit.speed_kmh ?? 0} km/h</div>
            </div>
            <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5">
              <div className="text-xs opacity-75">Rumbo</div>
              <div className="font-semibold">{selectedLiveUnit.heading ?? 0}°</div>
            </div>
            <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5 col-span-2 sm:col-span-1">
              <div className="text-xs opacity-75">Actualización</div>
              <div className="font-semibold">hace {selectedLiveUnit.age_sec ?? 0} s</div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-black/5 dark:bg-white/5 text-center text-sm opacity-75">
            Esperando señal BUS_GPS BLE en /api/gps/live
          </div>
        )}

        {mapSlot}
      </section>
    </div>
  );
}
