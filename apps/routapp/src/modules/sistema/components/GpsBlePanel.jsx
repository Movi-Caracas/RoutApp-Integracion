import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Bluetooth,
  Navigation,
  Radio,
  AlertTriangle,
  RefreshCw,
  Play,
  Square,
  CheckCircle2,
  XCircle,
  Compass,
  Gauge,
  Activity,
  Signal
} from 'lucide-react';

const DEFAULT_UNITS = ['U-01', 'R1-07'];
const DEFAULT_ROUTES = ['R1', 'R2', 'R3', 'R4', 'R5'];

const CARACAS_WAYPOINTS = [
  { name: 'Plaza Venezuela', lat: 10.4965, lon: -66.8835 },
  { name: 'Chacaíto', lat: 10.4920, lon: -66.8675 },
  { name: 'Altamira', lat: 10.4975, lon: -66.8485 },
  { name: 'Los Dos Caminos', lat: 10.4960, lon: -66.8320 }
];

function computeBearingDeg(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return ((toDeg(Math.atan2(y, x)) % 360) + 360) % 360;
}

function buildInterpolatedRoute(waypoints, stepsPerSegment = 5) {
  const points = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const heading = computeBearingDeg(a.lat, a.lon, b.lat, b.lon);
    for (let s = 0; s < stepsPerSegment; s++) {
      const t = s / stepsPerSegment;
      points.push({
        lat: a.lat + (b.lat - a.lat) * t,
        lon: a.lon + (b.lon - a.lon) * t,
        heading,
        segmentLabel: `${a.name} → ${b.name}`
      });
    }
  }
  const last = waypoints[waypoints.length - 1];
  const prev = waypoints[waypoints.length - 2];
  points.push({
    lat: last.lat,
    lon: last.lon,
    heading: computeBearingDeg(prev.lat, prev.lon, last.lat, last.lon),
    segmentLabel: last.name
  });
  return points;
}

const SIM_ROUTE_POINTS = buildInterpolatedRoute(CARACAS_WAYPOINTS, 5);

function headingToCardinal(deg) {
  if (!Number.isFinite(deg)) return '—';
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function getStatusTone(estado, connected, simActive) {
  if (estado === 'ALTA PRECISIÓN' || estado === 'FIX OK') return 'soft-ok';
  if (estado === 'SIN FIX') return 'soft-bad';
  if (estado === 'Buscando BUS_GPS...' || estado === 'Conectado · esperando fix' || simActive || connected) {
    return 'soft-warn';
  }
  return '';
}

function getTelemetryApi() {
  if (typeof window === 'undefined') return null;
  return window.MoviLegacy && window.MoviLegacy.telemetry ? window.MoviLegacy.telemetry : null;
}

function formatBleError(code) {
  switch (code) {
    case 'WEB_BLUETOOTH_UNSUPPORTED':
      return 'Este navegador no soporta Web Bluetooth. Usa Chrome o Edge en Android/PC sobre HTTPS.';
    case 'NotFoundError':
      return 'Selección cancelada o no se encontró ningún dispositivo anunciado como BUS_GPS.';
    case 'SecurityError':
      return 'Permiso bloqueado por el navegador. Verifica que la página cargue por HTTPS.';
    case 'NetworkError':
      return 'No se pudo abrir el enlace GATT con BUS_GPS. Acerca el dispositivo e inténtalo de nuevo.';
    case 'ALREADY_CONNECTING':
      return 'Ya hay una conexión BLE en progreso.';
    default:
      return code ? `Error BLE: ${code}` : 'No se pudo conectar con BUS_GPS.';
  }
}

/**
 * Panel completo de conexión al hardware localizador BLE BUS_GPS + simulador BLE 15 bytes.
 * Props:
 * - unitId: string (default 'U-01')
 * - routeName: string (default 'R1')
 * - onLiveFix?: (record) => void
 */
export default function GpsBlePanel({ unitId = 'U-01', routeName = 'R1', onLiveFix }) {
  const [selectedUnit, setSelectedUnit] = useState(unitId || 'U-01');
  const [selectedRoute, setSelectedRoute] = useState(routeName || 'R1');
  const [bleState, setBleState] = useState(() => {
    const api = getTelemetryApi();
    return api && typeof api.getBusGpsBleState === 'function'
      ? api.getBusGpsBleState()
      : {
          connected: false,
          connecting: false,
          deviceName: '',
          estado: 'Desconectado',
          seq: null,
          packetsRx: 0,
          packetsUploaded: 0,
          crcErrors: 0,
          lastFix: null,
          lastUploadOk: null,
          lastUploadAt: null,
          lastUploadError: null,
          lastPacketHex: '',
          queueSize: 0
        };
  });

  const [actionMsg, setActionMsg] = useState(null);
  const [flushing, setFlushing] = useState(false);
  const [simActive, setSimActive] = useState(false);
  const [simSegment, setSimSegment] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const simTimerRef = useRef(null);
  const simStepRef = useRef(0);
  const simSeqRef = useRef(0);
  const onLiveFixRef = useRef(onLiveFix);
  const selectedUnitRef = useRef(selectedUnit);
  const selectedRouteRef = useRef(selectedRoute);

  onLiveFixRef.current = onLiveFix;
  selectedUnitRef.current = selectedUnit;
  selectedRouteRef.current = selectedRoute;

  useEffect(() => {
    if (unitId) setSelectedUnit(unitId);
  }, [unitId]);

  useEffect(() => {
    if (routeName) setSelectedRoute(routeName);
  }, [routeName]);

  const envInfo = useMemo(() => {
    const hasBluetooth = typeof navigator !== 'undefined' && Boolean(navigator.bluetooth);
    const isSecure = typeof window !== 'undefined' && Boolean(window.isSecureContext);
    return {
      hasBluetooth,
      isSecure,
      bleReady: hasBluetooth && isSecure
    };
  }, []);

  const unitOptions = useMemo(() => {
    const set = new Set(DEFAULT_UNITS);
    if (unitId) set.add(unitId);
    if (selectedUnit) set.add(selectedUnit);
    return Array.from(set);
  }, [unitId, selectedUnit]);

  const routeOptions = useMemo(() => {
    const set = new Set(DEFAULT_ROUTES);
    if (routeName) set.add(routeName);
    if (selectedRoute) set.add(selectedRoute);
    return Array.from(set);
  }, [routeName, selectedRoute]);

  useEffect(() => {
    const api = getTelemetryApi();
    let unsub = () => {};
    if (api && typeof api.subscribeBle === 'function') {
      unsub = api.subscribeBle((snap) => {
        setBleState({ ...snap });
      });
    }

    const syncFromApi = () => {
      const current = getTelemetryApi();
      if (current && typeof current.getBusGpsBleState === 'function') {
        setBleState({ ...current.getBusGpsBleState() });
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('movi:gps-upload', syncFromApi);
      window.addEventListener('movi:gps-fix', syncFromApi);
    }

    const tick = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => {
      unsub();
      clearInterval(tick);
      if (typeof window !== 'undefined') {
        window.removeEventListener('movi:gps-upload', syncFromApi);
        window.removeEventListener('movi:gps-fix', syncFromApi);
      }
    };
  }, []);

  const stopSimulator = () => {
    if (simTimerRef.current) {
      clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    setSimActive(false);
    setSimSegment('');
  };

  useEffect(() => {
    return () => {
      if (simTimerRef.current) {
        clearInterval(simTimerRef.current);
        simTimerRef.current = null;
      }
    };
  }, []);

  const emitSimulatedPacket = () => {
    const api = getTelemetryApi();
    if (!api || typeof api.encodeBusGpsPacket !== 'function' || typeof api.injectSimulatedBlePacket !== 'function') {
      setActionMsg({ type: 'bad', text: 'Módulo MoviLegacy.telemetry no está disponible.' });
      stopSimulator();
      return;
    }

    const idx = simStepRef.current % SIM_ROUTE_POINTS.length;
    const pt = SIM_ROUTE_POINTS[idx];
    const seq = simSeqRef.current & 0xff;
    const speedKmh = 20 + ((idx * 3) % 14);

    simStepRef.current = (idx + 1) % SIM_ROUTE_POINTS.length;
    simSeqRef.current = (seq + 1) & 0xff;
    setSimSegment(pt.segmentLabel);

    const packet = api.encodeBusGpsPacket({
      flag: 2,
      lat: pt.lat,
      lon: pt.lon,
      speedKmh,
      heading: pt.heading,
      seq
    });

    api.injectSimulatedBlePacket(packet, {
      unitId: selectedUnitRef.current,
      routeName: selectedRouteRef.current,
      onFix: (record) => {
        if (typeof onLiveFixRef.current === 'function') {
          onLiveFixRef.current(record);
        }
      }
    });
  };

  const handleToggleSimulator = () => {
    if (simActive) {
      stopSimulator();
      setActionMsg({ type: 'info', text: 'Simulación BLE detenida.' });
      return;
    }
    const api = getTelemetryApi();
    if (!api || typeof api.encodeBusGpsPacket !== 'function') {
      setActionMsg({ type: 'bad', text: 'MoviLegacy.telemetry no cargado.' });
      return;
    }
    if (typeof api.startAutoFlush === 'function') {
      api.startAutoFlush(10000);
    }
    setActionMsg(null);
    setSimActive(true);
    emitSimulatedPacket();
    simTimerRef.current = setInterval(emitSimulatedPacket, 2000);
  };

  const handleToggleBle = async () => {
    const api = getTelemetryApi();
    if (!api) {
      setActionMsg({ type: 'bad', text: 'Módulo MoviLegacy.telemetry no cargado.' });
      return;
    }

    setActionMsg(null);

    if (bleState.connected) {
      await api.disconnectBusGpsBle();
      setActionMsg({ type: 'info', text: 'Localizador BLE BUS_GPS desconectado.' });
      return;
    }

    if (simActive) {
      stopSimulator();
    }

    const res = await api.connectBusGpsBle({
      unitId: selectedUnit,
      routeName: selectedRoute,
      onFix: (record) => {
        if (typeof onLiveFixRef.current === 'function') {
          onLiveFixRef.current(record);
        }
      }
    });

    if (res && res.ok) {
      setActionMsg({
        type: 'ok',
        text: `Conectado a ${(res.state && res.state.deviceName) || 'BUS_GPS'} para unidad ${selectedUnit} (${selectedRoute}).`
      });
    } else {
      setActionMsg({
        type: 'bad',
        text: formatBleError(res && res.error)
      });
    }
  };

  const handleForceFlush = async () => {
    const api = getTelemetryApi();
    if (!api) return;
    setFlushing(true);
    setActionMsg(null);
    try {
      if (api.queue && api.queue.length > 0) {
        const res = await api.flushBatch();
        const count = res && (res.flushed ?? res.inserted ?? res.count);
        setActionMsg({
          type: 'ok',
          text: `Lote enviado al servidor${count !== undefined ? ` (${count} registros)` : ''}.`
        });
      } else if (bleState.lastFix && typeof api.sendLiveFix === 'function') {
        const res = await api.sendLiveFix(bleState.lastFix);
        if (res && res.ok) {
          setActionMsg({ type: 'ok', text: `Posición actual de ${bleState.lastFix.unit_id} sincronizada con Supabase.` });
        } else {
          setActionMsg({ type: 'bad', text: `Error al sincronizar: ${(res && res.error) || 'Sin respuesta'}` });
        }
      } else {
        setActionMsg({ type: 'info', text: 'No hay paquetes en cola ni fix GPS recibido todavía.' });
      }
    } catch (err) {
      setActionMsg({
        type: 'bad',
        text: `Error al forzar envío: ${(err && err.message) || 'Fallo de red'}`
      });
    } finally {
      setFlushing(false);
    }
  };

  const lastFix = bleState.lastFix;
  const statusTone = getStatusTone(bleState.estado, bleState.connected, simActive);
  const uploadAgoSec = bleState.lastUploadAt
    ? Math.max(0, Math.floor((nowMs - bleState.lastUploadAt) / 1000))
    : null;

  return (
    <section
      className="card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        padding: '16px'
      }}
    >
      {/* Cabecera y semáforo BLE */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Bluetooth size={20} />
          <div>
            <div style={{ fontWeight: 700, fontSize: '15px', lineHeight: 1.2 }}>
              Localizador GPS Bluetooth (<span className="mono">BUS_GPS</span>)
            </div>
            <div className="lbl" style={{ marginTop: '2px' }}>
              ESP32 + NEO-M8N · Paquete binario 15 bytes LE · CRC-8 Dallas
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
          {simActive && (
            <span className="chip soft-warn" style={{ fontWeight: 700 }}>
              <Radio size={13} style={{ marginRight: '4px' }} />
              SIMULACIÓN BLE ACTIVA
            </span>
          )}
          <span className={`chip ${statusTone}`} style={{ fontWeight: 600 }}>
            <Signal size={13} style={{ marginRight: '4px' }} />
            {bleState.estado || 'Desconectado'}
            {bleState.connected && bleState.deviceName ? ` · ${bleState.deviceName}` : ''}
          </span>
        </div>
      </div>

      {/* Alerta HTTPS / Web Bluetooth */}
      {!envInfo.bleReady && (
        <div
          className="soft-warn"
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
            padding: '10px 12px',
            borderRadius: '10px',
            fontSize: '13px'
          }}
        >
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
          <div>
            <div style={{ fontWeight: 600 }}>
              Usa Chrome o Edge en Android/PC sobre HTTPS para conectar el localizador Bluetooth BUS_GPS
            </div>
            <div style={{ marginTop: '4px', opacity: 0.9, fontSize: '12px' }}>
              HTTPS seguro: <strong>{envInfo.isSecure ? 'OK' : 'No detectado'}</strong> · Web Bluetooth:{' '}
              <strong>{envInfo.hasBluetooth ? 'Disponible' : 'No soportado'}</strong>. Puedes usar el{' '}
              <strong>Simulador BLE</strong> abajo para validar el flujo completo sin el hardware físico.
            </div>
          </div>
        </div>
      )}

      {/* Selectores de Unidad y Ruta */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: '10px'
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span className="lbl">Unidad</span>
          <select
            value={selectedUnit}
            onChange={(e) => setSelectedUnit(e.target.value)}
            disabled={bleState.connected || bleState.connecting}
            style={{
              padding: '8px 10px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: 'transparent',
              color: 'inherit',
              fontSize: '13px',
              fontWeight: 600
            }}
          >
            {unitOptions.map((u) => (
              <option key={u} value={u} style={{ color: '#0f172a' }}>
                {u}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span className="lbl">Ruta</span>
          <select
            value={selectedRoute}
            onChange={(e) => setSelectedRoute(e.target.value)}
            disabled={bleState.connected || bleState.connecting}
            style={{
              padding: '8px 10px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: 'transparent',
              color: 'inherit',
              fontSize: '13px',
              fontWeight: 600
            }}
          >
            {routeOptions.map((r) => (
              <option key={r} value={r} style={{ color: '#0f172a' }}>
                {r}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Controles principales */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        <button
          type="button"
          className={bleState.connected ? 'btn-ghost' : 'btn-brand'}
          onClick={handleToggleBle}
          disabled={(!envInfo.bleReady && !bleState.connected) || bleState.connecting}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <Bluetooth size={16} />
          {bleState.connecting
            ? 'Buscando BUS_GPS...'
            : bleState.connected
              ? 'Desconectar BLE'
              : 'Conectar Localizador BLE (BUS_GPS)'}
        </button>

        <button
          type="button"
          className={simActive ? 'btn-brand' : 'btn-ghost'}
          onClick={handleToggleSimulator}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          {simActive ? <Square size={15} /> : <Play size={15} />}
          {simActive ? 'Detener simulación BLE' : 'Simular recorrido BLE (15 bytes CRC-8)'}
        </button>

        <button
          type="button"
          className="btn-ghost"
          onClick={handleForceFlush}
          disabled={flushing}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <RefreshCw size={15} />
          {flushing ? 'Enviando...' : 'Forzar envío ahora'}
        </button>
      </div>

      {simActive && (
        <div
          className="soft-warn"
          style={{
            padding: '8px 12px',
            borderRadius: '8px',
            fontSize: '12px',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: '6px'
          }}
        >
          <span>
            <strong>SIMULACIÓN BLE ACTIVA:</strong> emitiendo trama real de 15 bytes + CRC-8 cada 2 s ({selectedUnit} ·{' '}
            {selectedRoute}).
          </span>
          {simSegment && <span className="mono">{simSegment}</span>}
        </div>
      )}

      {actionMsg && (
        <div
          className={
            actionMsg.type === 'ok'
              ? 'soft-ok'
              : actionMsg.type === 'bad'
                ? 'soft-bad'
                : 'soft-warn'
          }
          style={{
            padding: '8px 12px',
            borderRadius: '8px',
            fontSize: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          {actionMsg.type === 'ok' ? (
            <CheckCircle2 size={15} />
          ) : actionMsg.type === 'bad' ? (
            <XCircle size={15} />
          ) : (
            <Activity size={15} />
          )}
          <span>{actionMsg.text}</span>
        </div>
      )}

      {/* Grilla de telemetría diagnóstica en vivo */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
          gap: '10px'
        }}
      >
        <div
          style={{
            padding: '10px',
            borderRadius: '10px',
            border: '1px solid rgba(148, 163, 184, 0.22)'
          }}
        >
          <div className="lbl" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Navigation size={12} /> Latitud / Longitud
          </div>
          <div className="mono" style={{ fontSize: '13px', fontWeight: 700, marginTop: '4px' }}>
            {lastFix && Number.isFinite(lastFix.lat) && Number.isFinite(lastFix.lon)
              ? `${lastFix.lat.toFixed(6)}, ${lastFix.lon.toFixed(6)}`
              : 'Sin coordenadas'}
          </div>
        </div>

        <div
          style={{
            padding: '10px',
            borderRadius: '10px',
            border: '1px solid rgba(148, 163, 184, 0.22)'
          }}
        >
          <div className="lbl" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Gauge size={12} /> Velocidad
          </div>
          <div className="mono" style={{ fontSize: '14px', fontWeight: 700, marginTop: '4px' }}>
            {lastFix && Number.isFinite(lastFix.speed_kmh)
              ? `${lastFix.speed_kmh.toFixed(1)} km/h`
              : '—'}
          </div>
        </div>

        <div
          style={{
            padding: '10px',
            borderRadius: '10px',
            border: '1px solid rgba(148, 163, 184, 0.22)'
          }}
        >
          <div className="lbl" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Compass size={12} /> Rumbo
          </div>
          <div className="mono" style={{ fontSize: '14px', fontWeight: 700, marginTop: '4px' }}>
            {lastFix && Number.isFinite(lastFix.heading)
              ? `${lastFix.heading.toFixed(1)}° (${headingToCardinal(lastFix.heading)})`
              : '—'}
          </div>
        </div>

        <div
          style={{
            padding: '10px',
            borderRadius: '10px',
            border: '1px solid rgba(148, 163, 184, 0.22)'
          }}
        >
          <div className="lbl">Precisión / Seq</div>
          <div className="mono" style={{ fontSize: '14px', fontWeight: 700, marginTop: '4px' }}>
            {lastFix && Number.isFinite(lastFix.accuracy_m) ? `±${lastFix.accuracy_m} m` : '—'} ·{' '}
            {bleState.seq !== null && bleState.seq !== undefined ? `#${bleState.seq}` : '#—'}
          </div>
        </div>

        <div
          style={{
            padding: '10px',
            borderRadius: '10px',
            border: '1px solid rgba(148, 163, 184, 0.22)'
          }}
        >
          <div className="lbl">Paquetes RX / Errores CRC</div>
          <div className="mono" style={{ fontSize: '14px', fontWeight: 700, marginTop: '4px' }}>
            <span>{bleState.packetsRx ?? 0}</span>
            {' / '}
            <span className={(bleState.crcErrors || 0) > 0 ? 'soft-bad' : ''}>
              {bleState.crcErrors ?? 0} CRC
            </span>
          </div>
        </div>

        <div
          style={{
            padding: '10px',
            borderRadius: '10px',
            border: '1px solid rgba(148, 163, 184, 0.22)'
          }}
        >
          <div className="lbl">Subidos / Cola offline</div>
          <div className="mono" style={{ fontSize: '14px', fontWeight: 700, marginTop: '4px' }}>
            <span>{bleState.packetsUploaded ?? 0}</span>
            {' / '}
            <span className={(bleState.queueSize || 0) > 0 ? 'soft-warn' : ''}>
              {bleState.queueSize ?? 0} cola
            </span>
          </div>
        </div>
      </div>

      {/* Estado de subida al servidor y última trama HEX */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          paddingTop: '6px',
          borderTop: '1px solid rgba(148, 163, 184, 0.2)',
          fontSize: '12px'
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
          <span className="lbl">Último envío a Supabase:</span>
          {bleState.lastUploadOk === true && (
            <span className="chip soft-ok">
              hace {uploadAgoSec ?? 0}s · OK
            </span>
          )}
          {bleState.lastUploadOk === false && (
            <span className="chip soft-bad">
              Error ({bleState.lastUploadError || 'red'}) · {bleState.queueSize ?? 0} en cola offline
            </span>
          )}
          {bleState.lastUploadOk === null && (
            <span className="chip">Sin envíos aún</span>
          )}
        </div>

        {bleState.lastPacketHex && (
          <div className="mono" style={{ fontSize: '11px', opacity: 0.78 }} title="Última trama binaria de 15 bytes">
            HEX: {bleState.lastPacketHex}
          </div>
        )}
      </div>
    </section>
  );
}
