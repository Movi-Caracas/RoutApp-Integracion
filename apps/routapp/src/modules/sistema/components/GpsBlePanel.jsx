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
        gap: '16px',
        padding: '20px',
        background: 'var(--rt-glass-bg, var(--rt-surface))',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        border: '1px solid var(--rt-glass-border, var(--rt-line))',
        borderRadius: 'var(--rt-radius-lg, 20px)',
        boxShadow: 'var(--rt-shadow-card)'
      }}
    >
      {/* Cabecera y semáforo BLE */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: 'var(--rt-radius-md, 14px)',
              background: 'var(--rt-surface-alt)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--rt-brand-cyan, #0073FF)',
              flexShrink: 0
            }}
          >
            <Bluetooth size={22} />
          </div>
          <div>
            <h3 style={{ fontFamily: 'var(--rt-font-display)', fontWeight: 700, fontSize: '18px', color: 'var(--rt-text)', lineHeight: 1.2, margin: 0 }}>
              Localizador GPS Bluetooth (<span className="mono">BUS_GPS</span>)
            </h3>
            <div style={{ color: 'var(--rt-muted)', fontSize: '13px', marginTop: '3px' }}>
              ESP32 + NEO-M8N · Paquete binario 15 bytes LE · CRC-8 Dallas
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
          {simActive && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '6px 12px',
                borderRadius: 'var(--rt-radius-sm, 8px)',
                background: 'rgba(245, 158, 11, 0.15)',
                color: '#D97706',
                border: '1px solid rgba(245, 158, 11, 0.3)',
                fontWeight: 700,
                fontSize: '12px',
                minHeight: '36px'
              }}
            >
              <Radio size={14} style={{ marginRight: '6px' }} />
              SIMULACIÓN BLE ACTIVA
            </span>
          )}
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '6px 12px',
              borderRadius: 'var(--rt-radius-sm, 8px)',
              background: statusTone === 'soft-ok' ? 'rgba(16, 185, 129, 0.15)' : statusTone === 'soft-bad' ? 'rgba(239, 68, 68, 0.15)' : statusTone === 'soft-warn' ? 'rgba(245, 158, 11, 0.15)' : 'var(--rt-surface-alt)',
              color: statusTone === 'soft-ok' ? '#047857' : statusTone === 'soft-bad' ? '#B91C1C' : statusTone === 'soft-warn' ? '#B45309' : 'var(--rt-text)',
              border: `1px solid ${statusTone === 'soft-ok' ? 'rgba(16, 185, 129, 0.3)' : statusTone === 'soft-bad' ? 'rgba(239, 68, 68, 0.3)' : statusTone === 'soft-warn' ? 'rgba(245, 158, 11, 0.3)' : 'var(--rt-line)'}`,
              fontWeight: 600,
              fontSize: '12px',
              minHeight: '36px'
            }}
          >
            <Signal size={14} style={{ marginRight: '6px' }} />
            {bleState.estado || 'Desconectado'}
            {bleState.connected && bleState.deviceName ? ` · ${bleState.deviceName}` : ''}
          </span>
        </div>
      </div>

      {/* Alerta HTTPS / Web Bluetooth */}
      {!envInfo.bleReady && (
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '12px',
            padding: '12px 16px',
            borderRadius: 'var(--rt-radius-md, 14px)',
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.28)',
            color: 'var(--rt-text)',
            fontSize: '13.5px'
          }}
        >
          <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: '2px', color: '#D97706' }} />
          <div>
            <div style={{ fontWeight: 700, color: 'var(--rt-text)' }}>
              Usa Chrome o Edge en Android/PC sobre HTTPS para conectar el localizador Bluetooth BUS_GPS
            </div>
            <div style={{ marginTop: '4px', color: 'var(--rt-muted)', fontSize: '12.5px' }}>
              HTTPS seguro: <strong style={{ color: 'var(--rt-text)' }}>{envInfo.isSecure ? 'OK' : 'No detectado'}</strong> · Web Bluetooth:{' '}
              <strong style={{ color: 'var(--rt-text)' }}>{envInfo.hasBluetooth ? 'Disponible' : 'No soportado'}</strong>. Puedes usar el{' '}
              <strong style={{ color: 'var(--rt-text)' }}>Simulador BLE</strong> abajo para validar el flujo completo sin el hardware físico.
            </div>
          </div>
        </div>
      )}

      {/* Selectores de Unidad y Ruta */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '12px'
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--rt-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Unidad</span>
          <select
            value={selectedUnit}
            onChange={(e) => setSelectedUnit(e.target.value)}
            disabled={bleState.connected || bleState.connecting}
            style={{
              padding: '10px 14px',
              borderRadius: 'var(--rt-radius-sm, 8px)',
              border: '1px solid var(--rt-line)',
              background: 'var(--rt-surface)',
              color: 'var(--rt-text)',
              fontSize: '14px',
              fontWeight: 600,
              minHeight: '44px',
              outline: 'none',
              cursor: 'pointer'
            }}
          >
            {unitOptions.map((u) => (
              <option key={u} value={u} style={{ background: 'var(--rt-surface)', color: 'var(--rt-text)' }}>
                {u}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--rt-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Ruta</span>
          <select
            value={selectedRoute}
            onChange={(e) => setSelectedRoute(e.target.value)}
            disabled={bleState.connected || bleState.connecting}
            style={{
              padding: '10px 14px',
              borderRadius: 'var(--rt-radius-sm, 8px)',
              border: '1px solid var(--rt-line)',
              background: 'var(--rt-surface)',
              color: 'var(--rt-text)',
              fontSize: '14px',
              fontWeight: 600,
              minHeight: '44px',
              outline: 'none',
              cursor: 'pointer'
            }}
          >
            {routeOptions.map((r) => (
              <option key={r} value={r} style={{ background: 'var(--rt-surface)', color: 'var(--rt-text)' }}>
                {r}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Controles principales */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
        <button
          type="button"
          onClick={handleToggleBle}
          disabled={(!envInfo.bleReady && !bleState.connected) || bleState.connecting}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            padding: '10px 18px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            background: bleState.connected ? 'var(--rt-surface-alt)' : 'var(--rt-brand-cyan, #0073FF)',
            color: bleState.connected ? 'var(--rt-text)' : '#FFFFFF',
            border: bleState.connected ? '1px solid var(--rt-line)' : 'none',
            fontWeight: 700,
            fontSize: '14px',
            minHeight: '44px',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            boxShadow: bleState.connected ? 'none' : '0 4px 14px rgba(0, 115, 255, 0.35)'
          }}
        >
          <Bluetooth size={18} />
          {bleState.connecting
            ? 'Buscando BUS_GPS...'
            : bleState.connected
              ? 'Desconectar BLE'
              : 'Conectar Localizador BLE (BUS_GPS)'}
        </button>

        <button
          type="button"
          onClick={handleToggleSimulator}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            padding: '10px 18px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            background: simActive ? 'var(--rt-brand-cyan, #0073FF)' : 'var(--rt-surface-alt)',
            color: simActive ? '#FFFFFF' : 'var(--rt-text)',
            border: simActive ? 'none' : '1px solid var(--rt-line)',
            fontWeight: 700,
            fontSize: '14px',
            minHeight: '44px',
            cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
        >
          {simActive ? <Square size={16} /> : <Play size={16} />}
          {simActive ? 'Detener simulación BLE' : 'Simular recorrido BLE (15 bytes CRC-8)'}
        </button>

        <button
          type="button"
          onClick={handleForceFlush}
          disabled={flushing}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            padding: '10px 18px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            background: 'var(--rt-surface-alt)',
            color: 'var(--rt-text)',
            border: '1px solid var(--rt-line)',
            fontWeight: 700,
            fontSize: '14px',
            minHeight: '44px',
            cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
        >
          <RefreshCw size={16} />
          {flushing ? 'Enviando...' : 'Forzar envío ahora'}
        </button>
      </div>

      {simActive && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.28)',
            fontSize: '13px',
            color: 'var(--rt-text)',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <span>
            <strong style={{ color: '#D97706' }}>SIMULACIÓN BLE ACTIVA:</strong> emitiendo trama real de 15 bytes + CRC-8 cada 2 s ({selectedUnit} ·{' '}
            {selectedRoute}).
          </span>
          {simSegment && <span className="mono" style={{ fontWeight: 600 }}>{simSegment}</span>}
        </div>
      )}

      {actionMsg && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            background: actionMsg.type === 'ok' ? 'rgba(16, 185, 129, 0.15)' : actionMsg.type === 'bad' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(245, 158, 11, 0.15)',
            color: actionMsg.type === 'ok' ? '#047857' : actionMsg.type === 'bad' ? '#B91C1C' : '#B45309',
            border: `1px solid ${actionMsg.type === 'ok' ? 'rgba(16, 185, 129, 0.3)' : actionMsg.type === 'bad' ? 'rgba(239, 68, 68, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`,
            fontSize: '13px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          {actionMsg.type === 'ok' ? (
            <CheckCircle2 size={16} />
          ) : actionMsg.type === 'bad' ? (
            <XCircle size={16} />
          ) : (
            <Activity size={16} />
          )}
          <span>{actionMsg.text}</span>
        </div>
      )}

      {/* Grilla de telemetría diagnóstica en vivo */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))',
          gap: '12px'
        }}
      >
        <div
          style={{
            padding: '12px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            border: '1px solid var(--rt-line)',
            background: 'var(--rt-surface)'
          }}
        >
          <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--rt-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: '5px' }}>
            <Navigation size={13} /> Latitud / Longitud
          </div>
          <div className="mono" style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--rt-text)', marginTop: '6px' }}>
            {lastFix && Number.isFinite(lastFix.lat) && Number.isFinite(lastFix.lon)
              ? `${lastFix.lat.toFixed(6)}, ${lastFix.lon.toFixed(6)}`
              : 'Sin coordenadas'}
          </div>
        </div>

        <div
          style={{
            padding: '12px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            border: '1px solid var(--rt-line)',
            background: 'var(--rt-surface)'
          }}
        >
          <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--rt-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: '5px' }}>
            <Gauge size={13} /> Velocidad
          </div>
          <div className="mono" style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--rt-text)', marginTop: '6px' }}>
            {lastFix && Number.isFinite(lastFix.speed_kmh)
              ? `${lastFix.speed_kmh.toFixed(1)} km/h`
              : '—'}
          </div>
        </div>

        <div
          style={{
            padding: '12px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            border: '1px solid var(--rt-line)',
            background: 'var(--rt-surface)'
          }}
        >
          <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--rt-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: '5px' }}>
            <Compass size={13} /> Rumbo
          </div>
          <div className="mono" style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--rt-text)', marginTop: '6px' }}>
            {lastFix && Number.isFinite(lastFix.heading)
              ? `${lastFix.heading.toFixed(1)}° (${headingToCardinal(lastFix.heading)})`
              : '—'}
          </div>
        </div>

        <div
          style={{
            padding: '12px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            border: '1px solid var(--rt-line)',
            background: 'var(--rt-surface)'
          }}
        >
          <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--rt-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Precisión / Seq</div>
          <div className="mono" style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--rt-text)', marginTop: '6px' }}>
            {lastFix && Number.isFinite(lastFix.accuracy_m) ? `±${lastFix.accuracy_m} m` : '—'} ·{' '}
            {bleState.seq !== null && bleState.seq !== undefined ? `#${bleState.seq}` : '#—'}
          </div>
        </div>

        <div
          style={{
            padding: '12px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            border: '1px solid var(--rt-line)',
            background: 'var(--rt-surface)'
          }}
        >
          <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--rt-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Paquetes RX / Errores CRC</div>
          <div className="mono" style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--rt-text)', marginTop: '6px' }}>
            <span>{bleState.packetsRx ?? 0}</span>
            {' / '}
            <span style={{ color: (bleState.crcErrors || 0) > 0 ? '#B91C1C' : 'inherit' }}>
              {bleState.crcErrors ?? 0} CRC
            </span>
          </div>
        </div>

        <div
          style={{
            padding: '12px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            border: '1px solid var(--rt-line)',
            background: 'var(--rt-surface)'
          }}
        >
          <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--rt-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Subidos / Cola offline</div>
          <div className="mono" style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--rt-text)', marginTop: '6px' }}>
            <span>{bleState.packetsUploaded ?? 0}</span>
            {' / '}
            <span style={{ color: (bleState.queueSize || 0) > 0 ? '#D97706' : 'inherit' }}>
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
          gap: '10px',
          paddingTop: '10px',
          borderTop: '1px solid var(--rt-line)',
          fontSize: '12.5px',
          color: 'var(--rt-muted)'
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontWeight: 600 }}>Último envío a Supabase:</span>
          {bleState.lastUploadOk === true && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '4px 10px',
                borderRadius: 'var(--rt-radius-sm, 8px)',
                background: 'rgba(16, 185, 129, 0.15)',
                color: '#047857',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                fontWeight: 700,
                fontSize: '11.5px'
              }}
            >
              hace {uploadAgoSec ?? 0}s · OK
            </span>
          )}
          {bleState.lastUploadOk === false && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '4px 10px',
                borderRadius: 'var(--rt-radius-sm, 8px)',
                background: 'rgba(239, 68, 68, 0.15)',
                color: '#B91C1C',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                fontWeight: 700,
                fontSize: '11.5px'
              }}
            >
              Error ({bleState.lastUploadError || 'red'}) · {bleState.queueSize ?? 0} en cola offline
            </span>
          )}
          {bleState.lastUploadOk === null && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '4px 10px',
                borderRadius: 'var(--rt-radius-sm, 8px)',
                background: 'var(--rt-surface-alt)',
                color: 'var(--rt-text)',
                border: '1px solid var(--rt-line)',
                fontWeight: 600,
                fontSize: '11.5px'
              }}
            >
              Sin envíos aún
            </span>
          )}
        </div>

        {bleState.lastPacketHex && (
          <div className="mono" style={{ fontSize: '11.5px', color: 'var(--rt-muted)' }} title="Última trama binaria de 15 bytes">
            HEX: {bleState.lastPacketHex}
          </div>
        )}
      </div>
    </section>
  );
}
