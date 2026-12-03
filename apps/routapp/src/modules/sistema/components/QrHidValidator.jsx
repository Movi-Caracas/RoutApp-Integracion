import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  History,
  Keyboard,
  Play,
  QrCode,
  Radio,
  ScanLine,
  ShieldAlert,
  Users,
  WifiOff,
  XCircle
} from 'lucide-react';

const DEDUPE_WINDOW_MS = 60_000;
const OFFLINE_QUEUE_KEY = 'movi_qr_hid_offline_queue_v1';

const DEMO_PASSENGERS = [
  { cedula: '20111222', nombres: 'María', apellidos: 'González', rol: 'pasajero' },
  { cedula: '24555888', nombres: 'Carlos', apellidos: 'Rodríguez', rol: 'estudiante' },
  { cedula: '10999333', nombres: 'Carmen', apellidos: 'Mendoza', rol: 'mayor' },
  { cedula: '26888444', nombres: 'Luis', apellidos: 'Hernández', rol: 'pasajero' }
];

let audioCtx = null;
function playBeep(kind) {
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    audioCtx = audioCtx || new AudioCtor();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;
    const notes =
      kind === 'ok'
        ? [[880, 0], [1320, 0.11]]
        : kind === 'dup'
          ? [[520, 0], [420, 0.14]]
          : [[240, 0], [170, 0.16]];
    notes.forEach(([freq, delay]) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = kind === 'ok' ? 'sine' : 'square';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(kind === 'ok' ? 0.18 : 0.08, now + delay + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.16);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + 0.18);
    });
  } catch (_) {}
}

function mapRolToPerfil(rol) {
  const s = String(rol || '').toLowerCase().trim();
  if (s.includes('est')) return 'ESTUDIANTE';
  if (s.includes('mayor') || s.includes('tercera') || s.includes('adulto')) return 'ADULTO_MAYOR';
  if (s.includes('disc') || s.includes('conapdis')) return 'DISCAPACIDAD';
  return 'GENERAL';
}

function maskRaw(raw) {
  const s = String(raw || '').replace(/[\r\n]/g, '');
  if (!s) return '—';
  if (s.length <= 36) return s;
  return `${s.slice(0, 22)}…${s.slice(-10)} (${s.length} chars)`;
}

function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString('es-VE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
}

let scanUidSeq = 0;
function nextScanId(ts) {
  scanUidSeq += 1;
  const rand = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : String(scanUidSeq);
  return `${ts}-${rand}`;
}

function enqueueOfflineBoarding(item) {
  try {
    const prev = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
    const next = [item, ...(Array.isArray(prev) ? prev : [])].slice(0, 200);
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
    return next.length;
  } catch (_) {
    return 1;
  }
}

function getOfflineQueueLength() {
  try {
    const prev = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
    return Array.isArray(prev) ? prev.length : 0;
  } catch (_) {
    return 0;
  }
}

function extractOccupancy(resp) {
  if (!resp || typeof resp !== 'object') return { aboard: null, capacity: null };
  const occ = resp.ocupacion || resp.aforo || resp.unidad || resp.data || resp;
  const aboard =
    resp.aforo_actual ??
    occ.aforo_actual ??
    resp.occupancy_aboard ??
    occ.occupancy_aboard ??
    resp.pasajeros_actuales ??
    occ.pasajeros_actuales ??
    null;
  const capacity =
    resp.capacidad_total ??
    occ.capacidad_total ??
    resp.occupancy_capacity ??
    occ.occupancy_capacity ??
    resp.capacidad ??
    occ.capacidad ??
    null;
  return {
    aboard: Number.isFinite(Number(aboard)) ? Number(aboard) : null,
    capacity: Number.isFinite(Number(capacity)) ? Number(capacity) : null
  };
}

function isDuplicateError(errOrResp) {
  if (!errOrResp) return false;
  const status = errOrResp.status || errOrResp.statusCode || (errOrResp.response && errOrResp.response.status);
  if (status === 409) return true;
  const code = String(errOrResp.code || errOrResp.error || (errOrResp.data && errOrResp.data.error) || '').toUpperCase();
  if (code.includes('DUPLICATE_BOARDING') || code.includes('DUPLICADO')) return true;
  const msg = String(errOrResp.message || errOrResp.msg || '').toUpperCase();
  return msg.includes('409') || msg.includes('DUPLICATE_BOARDING');
}

async function sendBoardingRequest(body) {
  const legacyApi = typeof window !== 'undefined' && window.MoviLegacy && window.MoviLegacy.api;
  if (legacyApi && typeof legacyApi.boardTrip === 'function') {
    const res = await legacyApi.boardTrip(body);
    if (res && (res.ok === false || isDuplicateError(res))) {
      const err = new Error(res.message || res.error || 'Error validando abordaje');
      err.status = res.status || (isDuplicateError(res) ? 409 : 400);
      err.code = res.code || res.error;
      err.data = res;
      throw err;
    }
    return res;
  }
  const resp = await fetch('/api/v1/viajes/abordar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body)
  });
  let data = null;
  try {
    data = await resp.json();
  } catch (_) {}
  if (!resp.ok) {
    const err = new Error((data && (data.message || data.error)) || `HTTP ${resp.status}`);
    err.status = resp.status;
    err.code = data && (data.code || data.error);
    err.data = data;
    throw err;
  }
  return data || { ok: true };
}

export default function QrHidValidator({ unitId = 'U-01', routeId = 'R1', onValidated }) {
  const [status, setStatus] = useState({ state: 'idle' });
  const [history, setHistory] = useState([]);
  const [lastRaw, setLastRaw] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [inputFocused, setInputFocused] = useState(false);
  const [hidAttached, setHidAttached] = useState(false);
  const [offlineCount, setOfflineCount] = useState(() => getOfflineQueueLength());
  const [occupancy, setOccupancy] = useState({ aboard: null, capacity: 32 });

  const inputRef = useRef(null);
  const dedupeMapRef = useRef(new Map());
  const resetTimerRef = useRef(null);
  const simSeqRef = useRef(0);
  const onValidatedRef = useRef(onValidated);
  onValidatedRef.current = onValidated;

  const pushHistory = useCallback((entry) => {
    setHistory((prev) => [entry, ...prev].slice(0, 10));
  }, []);

  const scheduleIdleReset = useCallback(() => {
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    resetTimerRef.current = setTimeout(() => {
      setStatus((cur) => (cur.state === 'busy' ? cur : { state: 'idle' }));
    }, 5500);
  }, []);

  const processScan = useCallback(
    async (parsedInput, rawInput, source = 'HID') => {
      const started = performance.now();
      const raw = String(rawInput || '').trim();
      if (!raw) return;

      setLastRaw(raw);
      setManualInput('');

      const qrApi = typeof window !== 'undefined' && window.MoviLegacy && window.MoviLegacy.qr;
      const parsed =
        parsedInput && typeof parsedInput === 'object'
          ? parsedInput
          : qrApi && typeof qrApi.readToken === 'function'
            ? qrApi.readToken(raw)
            : { ok: false, code: 'modulo', msg: 'Módulo MoviLegacy.qr no disponible.' };

      const now = Date.now();

      if (!parsed.ok) {
        const ms = Math.max(1, Math.round(performance.now() - started));
        const res = {
          ok: false,
          status: 'rejected',
          code: parsed.code || 'invalido',
          msg: parsed.msg || 'Código QR inválido.',
          raw,
          unitId,
          routeId,
          ms,
          ts: now
        };
        setStatus({
          state: 'bad',
          title: parsed.code === 'firma' ? 'FIRMA INVÁLIDA' : parsed.code === 'vencido' ? 'PASE VENCIDO' : 'QR RECHAZADO',
          sub: res.msg,
          code: res.code,
          ms
        });
        playBeep('bad');
        pushHistory({
          id: nextScanId(now),
          ts: now,
          name: parsed.p && parsed.p.n ? parsed.p.n : 'Lectura rechazada',
          credId: parsed.p && parsed.p.i ? parsed.p.i : '—',
          ok: false,
          kind: 'bad',
          code: res.code,
          ms,
          source
        });
        scheduleIdleReset();
        if (typeof onValidatedRef.current === 'function') onValidatedRef.current(res);
        return;
      }

      const payload = parsed.payload || {};
      const dedupeKey = `${unitId}::${payload.i || raw}`;
      const lastTs = dedupeMapRef.current.get(dedupeKey);
      if (lastTs && now - lastTs < DEDUPE_WINDOW_MS) {
        const waitSec = Math.ceil((DEDUPE_WINDOW_MS - (now - lastTs)) / 1000);
        const ms = Math.max(1, Math.round(performance.now() - started));
        const res = {
          ok: false,
          status: 'duplicate',
          code: 'DUPLICATE_BOARDING',
          msg: `PASE YA VALIDADO RECIENTEMENTE (espera ${waitSec}s)`,
          payload,
          raw,
          unitId,
          routeId,
          ms,
          ts: now
        };
        setStatus({
          state: 'dup',
          title: 'PASE YA VALIDADO RECIENTEMENTE',
          sub: `${payload.n || payload.i} · bloqueo anti-doble lectura (${waitSec}s restantes)`,
          payload,
          code: 'DUPLICATE_BOARDING',
          ms
        });
        playBeep('dup');
        pushHistory({
          id: nextScanId(now),
          ts: now,
          name: payload.n || 'Pasajero',
          credId: payload.i || '—',
          ok: false,
          kind: 'dup',
          code: 'DUPLICADO_60S',
          ms,
          source
        });
        scheduleIdleReset();
        if (typeof onValidatedRef.current === 'function') onValidatedRef.current(res);
        return;
      }

      setStatus({
        state: 'busy',
        title: 'VALIDANDO ABORDAJE…',
        sub: `${payload.n || payload.i} · registrando en ${unitId}`
      });

      const perfil = mapRolToPerfil(payload.r);
      const reqBody = {
        unidad_id: unitId,
        ruta_id: routeId,
        pasajero_id: payload.i,
        perfil_tarifario: perfil,
        metodo_validacion: 'QR_HID'
      };

      try {
        const apiResp = await sendBoardingRequest(reqBody);
        const ms = Math.max(1, Math.round(performance.now() - started));
        dedupeMapRef.current.set(dedupeKey, now);

        const occ = extractOccupancy(apiResp);
        setOccupancy((prev) => ({
          aboard: occ.aboard != null ? occ.aboard : (prev.aboard != null ? prev.aboard + 1 : 1),
          capacity: occ.capacity != null ? occ.capacity : (prev.capacity || 32)
        }));

        const nextAboard = occ.aboard != null ? occ.aboard : (occupancy.aboard != null ? occupancy.aboard + 1 : 1);
        const nextCap = occ.capacity != null ? occ.capacity : (occupancy.capacity || 32);

        const res = {
          ok: true,
          status: 'approved',
          offline: false,
          normalized: !!parsed.normalized,
          payload,
          perfil,
          aforo_actual: nextAboard,
          capacidad_total: nextCap,
          apiResp,
          raw,
          unitId,
          routeId,
          ms,
          ts: now
        };

        setStatus({
          state: 'ok',
          title: 'APROBADO',
          offline: false,
          normalized: !!parsed.normalized,
          payload,
          perfil,
          aboard: nextAboard,
          capacity: nextCap,
          ms
        });
        playBeep('ok');
        pushHistory({
          id: nextScanId(now),
          ts: now,
          name: payload.n || 'Pasajero Movi UNC',
          credId: payload.i || '—',
          ok: true,
          kind: 'ok',
          code: parsed.normalized ? 'OK (ES)' : 'OK',
          ms,
          source
        });
        scheduleIdleReset();
        if (typeof onValidatedRef.current === 'function') onValidatedRef.current(res);
      } catch (err) {
        const ms = Math.max(1, Math.round(performance.now() - started));
        if (isDuplicateError(err)) {
          dedupeMapRef.current.set(dedupeKey, now);
          const res = {
            ok: false,
            status: 'duplicate',
            code: 'DUPLICATE_BOARDING',
            msg: 'PASE YA VALIDADO RECIENTEMENTE',
            payload,
            raw,
            unitId,
            routeId,
            ms,
            ts: now
          };
          setStatus({
            state: 'dup',
            title: 'PASE YA VALIDADO RECIENTEMENTE',
            sub: `${payload.n || payload.i} · rechazado por servidor (409 DUPLICATE_BOARDING)`,
            payload,
            code: '409 DUPLICATE_BOARDING',
            ms
          });
          playBeep('dup');
          pushHistory({
            id: nextScanId(now),
            ts: now,
            name: payload.n || 'Pasajero',
            credId: payload.i || '—',
            ok: false,
            kind: 'dup',
            code: '409_DUP',
            ms,
            source
          });
          scheduleIdleReset();
          if (typeof onValidatedRef.current === 'function') onValidatedRef.current(res);
          return;
        }

        // Fallback offline: firma HMAC-SHA256 ya verificada localmente, se aprueba en cola Edge
        dedupeMapRef.current.set(dedupeKey, now);
        const qLen = enqueueOfflineBoarding({ ...reqBody, queued_at: new Date(now).toISOString(), payload });
        setOfflineCount(qLen);

        const nextAboard = occupancy.aboard != null ? occupancy.aboard + 1 : 1;
        const nextCap = occupancy.capacity || 32;
        setOccupancy({ aboard: nextAboard, capacity: nextCap });

        const res = {
          ok: true,
          status: 'approved_offline',
          offline: true,
          normalized: !!parsed.normalized,
          payload,
          perfil,
          aforo_actual: nextAboard,
          capacidad_total: nextCap,
          raw,
          unitId,
          routeId,
          ms,
          ts: now
        };
        setStatus({
          state: 'ok',
          title: 'APROBADO',
          offline: true,
          normalized: !!parsed.normalized,
          payload,
          perfil,
          aboard: nextAboard,
          capacity: nextCap,
          ms
        });
        playBeep('ok');
        pushHistory({
          id: nextScanId(now),
          ts: now,
          name: payload.n || 'Pasajero Movi UNC',
          credId: payload.i || '—',
          ok: true,
          kind: 'ok',
          code: 'OFFLINE_COLA',
          ms,
          source
        });
        scheduleIdleReset();
        if (typeof onValidatedRef.current === 'function') onValidatedRef.current(res);
      }
    },
    [occupancy.aboard, occupancy.capacity, pushHistory, routeId, scheduleIdleReset, unitId]
  );

  useEffect(() => {
    const qrApi = typeof window !== 'undefined' && window.MoviLegacy && window.MoviLegacy.qr;
    if (!qrApi || typeof qrApi.attachHidScanner !== 'function') {
      setHidAttached(false);
      return undefined;
    }
    const detach = qrApi.attachHidScanner({
      allowFocusedInputId: 'qr-hid-input',
      onScan: (parsed, raw) => {
        processScan(parsed, raw, 'HID');
      }
    });
    setHidAttached(true);
    return () => {
      if (typeof detach === 'function') detach();
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, [processScan]);

  const handleManualSubmit = (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const val = manualInput.trim();
    if (!val) return;
    processScan(null, val, 'MANUAL');
  };

  const handleManualKeyDown = (e) => {
    if (e.key === 'Enter' && !e.defaultPrevented) {
      const val = manualInput.trim();
      if (val) {
        e.preventDefault();
        processScan(null, val, 'MANUAL');
      }
    }
  };

  const dispatchHidKeystrokes = (rawToken) => {
    if (document.activeElement && document.activeElement !== document.body && document.activeElement.id !== 'qr-hid-input') {
      try {
        document.activeElement.blur();
      } catch (_) {}
    }
    for (let i = 0; i < rawToken.length; i++) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: rawToken[i], bubbles: true }));
    }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  };

  const simulateValidHid = () => {
    const qrApi = typeof window !== 'undefined' && window.MoviLegacy && window.MoviLegacy.qr;
    if (!qrApi || typeof qrApi.makeToken !== 'function') return;
    const seq = simSeqRef.current++;
    const base = DEMO_PASSENGERS[seq % DEMO_PASSENGERS.length];
    const uniqueCed = String(Number(base.cedula) + Math.floor(seq / DEMO_PASSENGERS.length));
    const token = qrApi.makeToken({
      cedula: uniqueCed,
      nombres: base.nombres,
      apellidos: base.apellidos,
      rol: base.rol
    });
    dispatchHidKeystrokes(token);
  };

  const simulateInvalidSignature = () => {
    const qrApi = typeof window !== 'undefined' && window.MoviLegacy && window.MoviLegacy.qr;
    if (!qrApi || typeof qrApi.makeToken !== 'function') return;
    const token = qrApi.makeToken(DEMO_PASSENGERS[0]);
    const parts = token.split('.');
    const badSig = parts[2]
      ? (parts[2][0] === 'A' ? 'B' : 'A') + parts[2].slice(1)
      : 'INVALIDA00000000';
    dispatchHidKeystrokes(`${parts[0]}.${parts[1]}.${badSig}`);
  };

  const focusHidInput = () => {
    if (inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  };

  const screenStyle =
    status.state === 'ok'
      ? { background: 'linear-gradient(135deg, #059669, #047857)', color: '#fff' }
      : status.state === 'dup'
        ? { background: 'linear-gradient(135deg, #D97706, #B45309)', color: '#fff' }
        : status.state === 'bad'
          ? { background: 'linear-gradient(135deg, #DC2626, #991B1B)', color: '#fff' }
          : undefined;

  return (
    <section
      data-tour="drv-qr-hid"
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
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifycontent: 'space-between', gap: '12px' }}>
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
            <QrCode size={22} />
          </div>
          <div>
            <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--rt-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Lector Físico QR HID · MUNC2 (HMAC-SHA256)</div>
            <h3 style={{ fontFamily: 'var(--rt-font-display)', fontWeight: 700, fontSize: '18px', color: 'var(--rt-text)', lineHeight: 1.2, margin: '2px 0 0 0' }}>
              Validador de Unidad {unitId}
            </h3>
          </div>
        </div>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 12px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            background: hidAttached ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
            color: hidAttached ? '#047857' : '#B91C1C',
            border: `1px solid ${hidAttached ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
            fontWeight: 700,
            fontSize: '12px',
            minHeight: '36px'
          }}
        >
          <Radio size={14} />
          {hidAttached
            ? 'Lector físico HID: LISTO (esperando escaneo MUNC2...)'
            : 'Módulo QR HID no cargado'}
        </span>
      </div>

      {/* Pantalla de resultado */}
      <div
        style={{
          ...(screenStyle || { background: 'var(--rt-surface-alt)', color: 'var(--rt-text)' }),
          borderRadius: 'var(--rt-radius-md, 14px)',
          padding: '24px 16px',
          textAlign: 'center',
          display: 'grid',
          placeItems: 'center',
          gap: '8px',
          minHeight: '200px',
          border: '1px solid var(--rt-line)',
          transition: 'all 0.2s ease',
          boxShadow: '0 4px 20px rgba(3, 24, 68, 0.06)'
        }}
        aria-live="assertive"
      >
        {status.state === 'idle' && (
          <>
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                background: 'var(--rt-surface)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--rt-brand-cyan, #0073FF)',
                boxShadow: '0 4px 12px rgba(0, 115, 255, 0.15)'
              }}
            >
              <ScanLine size={28} />
            </div>
            <h4 style={{ fontFamily: 'var(--rt-font-display)', fontWeight: 700, fontSize: '18px', color: 'var(--rt-text)', margin: '4px 0 0 0' }}>ESPERANDO ESCANEO MUNC2…</h4>
            <p style={{ fontSize: '13px', color: 'var(--rt-muted)', maxWidth: '38ch', margin: 0, lineHeight: 1.4 }}>
              Acerca el QR del pasajero al lector físico USB/Bluetooth HID. La lectura se procesa automáticamente al recibir Enter.
            </p>
            <div className="mono" style={{ fontSize: '11.5px', color: 'var(--rt-muted)', marginTop: '4px' }}>
              Unidad {unitId} · Ruta {routeId} · Aforo:{' '}
              {occupancy.aboard != null ? `${occupancy.aboard}/${occupancy.capacity}` : `—/${occupancy.capacity}`}
            </div>
          </>
        )}

        {status.state === 'busy' && (
          <>
            <ScanLine size={48} className="animate-pulse" style={{ color: 'var(--rt-brand-cyan)' }} />
            <h4 style={{ fontFamily: 'var(--rt-font-display)', fontWeight: 700, fontSize: '18px', color: 'var(--rt-text)', margin: '4px 0 0 0' }}>{status.title}</h4>
            <div style={{ fontSize: '13px', color: 'var(--rt-muted)' }}>{status.sub}</div>
          </>
        )}

        {status.state === 'ok' && (
          <>
            <CheckCircle2 size={54} />
            <div style={{ fontFamily: 'var(--rt-font-display)', fontWeight: 700, fontSize: '26px', letterSpacing: '-0.02em', lineHeight: 1.1 }}>
              {status.title}
              {status.offline ? ' (OFFLINE)' : ''}
            </div>
            <div style={{ fontWeight: 700, fontSize: '17px' }}>
              {(status.payload && status.payload.n) || 'Pasajero Movi UNC'}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px', marginTop: '4px', fontSize: '12px', fontWeight: 700 }}>
              <span style={{ padding: '4px 10px', borderRadius: 'var(--rt-radius-sm, 8px)', background: 'rgba(255,255,255,0.2)' }}>
                CI: {(status.payload && status.payload.c) || '—'}
              </span>
              <span style={{ padding: '4px 10px', borderRadius: 'var(--rt-radius-sm, 8px)', background: 'rgba(255,255,255,0.2)' }}>
                Perfil: {status.perfil || (status.payload && status.payload.r) || 'GENERAL'}
              </span>
              <span className="mono" style={{ padding: '4px 10px', borderRadius: 'var(--rt-radius-sm, 8px)', background: 'rgba(255,255,255,0.2)' }}>
                {status.ms} ms
              </span>
              <span style={{ padding: '4px 10px', borderRadius: 'var(--rt-radius-sm, 8px)', background: 'rgba(255,255,255,0.25)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Users size={14} />
                Aforo {status.aboard}/{status.capacity}
              </span>
            </div>
            <div className="mono" style={{ fontSize: '11.5px', opacity: 0.9, marginTop: '4px' }}>
              ID: {(status.payload && status.payload.i) || '—'}
              {status.normalized ? ' · Teclado ES normalizado' : ''}
              {status.offline ? ' · En cola local sin señal' : ''}
            </div>
          </>
        )}

        {status.state === 'dup' && (
          <>
            <AlertTriangle size={54} />
            <div style={{ fontFamily: 'var(--rt-font-display)', fontWeight: 700, fontSize: '20px', letterSpacing: '-0.02em', lineHeight: 1.1 }}>{status.title}</div>
            <div style={{ fontSize: '13.5px', fontWeight: 600, opacity: 0.95, maxWidth: '38ch' }}>{status.sub}</div>
            <div className="mono" style={{ fontSize: '11.5px', opacity: 0.85, marginTop: '4px' }}>
              {status.code} · {status.ms} ms
            </div>
          </>
        )}

        {status.state === 'bad' && (
          <>
            <XCircle size={54} />
            <div style={{ fontFamily: 'var(--rt-font-display)', fontWeight: 700, fontSize: '22px', letterSpacing: '-0.02em', lineHeight: 1.1 }}>{status.title}</div>
            <div style={{ fontSize: '13.5px', fontWeight: 600, opacity: 0.95, maxWidth: '38ch' }}>{status.sub}</div>
            <div className="mono" style={{ fontSize: '11.5px', opacity: 0.85, marginTop: '4px' }}>
              Código: {status.code} · {status.ms} ms
            </div>
          </>
        )}
      </div>

      {/* Campo enfocable para tablet Android / pegado manual */}
      <form onSubmit={handleManualSubmit} style={{ display: 'grid', gap: '8px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <label htmlFor="qr-hid-input" style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--rt-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Keyboard size={14} />
            Captura HID enfocable / Pegado manual MUNC2
          </label>
          <button
            type="button"
            onClick={focusHidInput}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 12px',
              borderRadius: 'var(--rt-radius-sm, 8px)',
              background: inputFocused ? 'rgba(16, 185, 129, 0.15)' : 'var(--rt-surface-alt)',
              color: inputFocused ? '#047857' : 'var(--rt-brand-cyan, #0073FF)',
              border: `1px solid ${inputFocused ? 'rgba(16, 185, 129, 0.3)' : 'var(--rt-line)'}`,
              fontWeight: 700,
              fontSize: '12px',
              cursor: 'pointer',
              minHeight: '36px'
            }}
          >
            <Keyboard size={13} />
            {inputFocused ? 'Lector físico enfocado' : 'Enfocar lector físico'}
          </button>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            ref={inputRef}
            id="qr-hid-input"
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            onKeyDown={handleManualKeyDown}
            onFocus={() => setInputFocused(true)}
            onBlur={() => setInputFocused(false)}
            placeholder="Escanea con lector físico o pega MUNC2.xxx.yyy + Enter…"
            className="mono"
            style={{
              flex: 1,
              minWidth: 0,
              padding: '10px 14px',
              borderRadius: 'var(--rt-radius-sm, 8px)',
              border: '1px solid var(--rt-line)',
              background: 'var(--rt-surface)',
              color: 'var(--rt-text)',
              fontSize: '13.5px',
              minHeight: '44px',
              outline: 'none'
            }}
          />
          <button
            type="submit"
            style={{
              padding: '10px 18px',
              borderRadius: 'var(--rt-radius-sm, 8px)',
              background: 'var(--rt-surface-alt)',
              color: 'var(--rt-text)',
              border: '1px solid var(--rt-line)',
              fontWeight: 700,
              fontSize: '13.5px',
              minHeight: '44px',
              cursor: 'pointer',
              flex: 'none'
            }}
          >
            Validar
          </button>
        </div>
      </form>

      {/* Botones de simulación HID real */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
        <button
          type="button"
          onClick={simulateValidHid}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            padding: '12px 18px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            background: 'var(--rt-brand-cyan, #0073FF)',
            color: '#FFFFFF',
            border: 'none',
            fontWeight: 700,
            fontSize: '14px',
            minHeight: '44px',
            cursor: 'pointer',
            boxShadow: '0 4px 14px rgba(0, 115, 255, 0.35)'
          }}
        >
          <Play size={16} />
          Simular escaneo lector HID
        </button>
        <button
          type="button"
          onClick={simulateInvalidSignature}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            padding: '12px 18px',
            borderRadius: 'var(--rt-radius-sm, 8px)',
            background: 'var(--rt-surface-alt)',
            color: 'var(--rt-text)',
            border: '1px solid var(--rt-line)',
            fontWeight: 700,
            fontSize: '14px',
            minHeight: '44px',
            cursor: 'pointer'
          }}
        >
          <ShieldAlert size={16} />
          Simular firma inválida
        </button>
      </div>

      {/* Diagnóstico último raw */}
      <div
        style={{
          borderRadius: 'var(--rt-radius-sm, 8px)',
          background: 'var(--rt-surface)',
          border: '1px solid var(--rt-line)',
          padding: '10px 14px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          fontSize: '12.5px'
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <span style={{ color: 'var(--rt-muted)', fontWeight: 600 }}>Último raw HID: </span>
          <span className="mono break-all" style={{ color: 'var(--rt-text)' }}>{maskRaw(lastRaw)}</span>
        </div>
        {offlineCount > 0 && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 10px',
              borderRadius: 'var(--rt-radius-sm, 8px)',
              background: 'rgba(245, 158, 11, 0.15)',
              color: '#B45309',
              border: '1px solid rgba(245, 158, 11, 0.3)',
              fontWeight: 700,
              fontSize: '11.5px',
              flex: 'none'
            }}
          >
            <WifiOff size={13} />
            {offlineCount} en cola offline
          </span>
        )}
      </div>

      {/* Historial de últimas 10 lecturas */}
      <div style={{ borderRadius: 'var(--rt-radius-md, 14px)', border: '1px solid var(--rt-line)', overflow: 'hidden', background: 'var(--rt-surface)' }}>
        <div
          style={{
            padding: '10px 14px',
            background: 'var(--rt-surface-alt)',
            borderBottom: '1px solid var(--rt-line)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '12.5px',
            fontWeight: 600,
            color: 'var(--rt-muted)'
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--rt-text)' }}>
            <History size={14} />
            Últimas 10 lecturas HID
          </span>
          <span className="mono" style={{ fontSize: '11.5px' }}>{history.length}/10</span>
        </div>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: '220px', overflowY: 'auto' }}>
          {history.length === 0 ? (
            <li style={{ padding: '16px', color: 'var(--rt-muted)', textAlign: 'center', fontSize: '13px' }}>
              Sin lecturas aún. Usa el lector físico o pulsa “Simular escaneo lector HID”.
            </li>
          ) : (
            history.map((item) => (
              <li
                key={item.id}
                style={{
                  padding: '10px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  flexWrap: 'wrap',
                  borderBottom: '1px solid var(--rt-line)',
                  fontSize: '12.5px'
                }}
              >
                <span className="mono" style={{ color: 'var(--rt-muted)', fontSize: '11.5px' }}>{fmtTime(item.ts)}</span>
                <span style={{ fontWeight: 700, color: 'var(--rt-text)', flex: 1, minWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</span>
                <span className="mono" style={{ fontSize: '11px', color: 'var(--rt-muted)' }}>
                  {String(item.credId).slice(0, 14)}
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '2px 8px',
                    borderRadius: 'var(--rt-radius-sm, 6px)',
                    background: item.kind === 'ok' ? 'rgba(16, 185, 129, 0.15)' : item.kind === 'dup' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                    color: item.kind === 'ok' ? '#047857' : item.kind === 'dup' ? '#B45309' : '#B91C1C',
                    border: `1px solid ${item.kind === 'ok' ? 'rgba(16, 185, 129, 0.3)' : item.kind === 'dup' ? 'rgba(245, 158, 11, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
                    fontWeight: 700,
                    fontSize: '11px'
                  }}
                >
                  {item.kind === 'ok' ? item.code : item.kind === 'dup' ? 'Duplicado' : `Rechazado (${item.code})`}
                </span>
                <span className="mono" style={{ fontSize: '11px', color: 'var(--rt-muted)' }}>{item.ms}ms</span>
              </li>
            ))
          )}
        </ul>
      </div>
    </section>
  );
}
