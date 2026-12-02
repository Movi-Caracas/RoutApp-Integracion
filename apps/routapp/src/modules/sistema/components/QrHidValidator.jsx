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
          id: `${now}-${Math.random()}`,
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
          id: `${now}-${Math.random()}`,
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
          id: `${now}-${Math.random()}`,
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
            id: `${now}-${Math.random()}`,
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
          id: `${now}-${Math.random()}`,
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
    <section data-tour="drv-qr-hid" className="card p-4 md:p-5 grid gap-3.5 content-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="lbl">Lector Físico QR HID · MUNC2 (HMAC-SHA256)</div>
          <h3 className="font-extrabold text-[17px] flex items-center gap-2">
            <QrCode size={18} className="text-brand" />
            Validador de Unidad {unitId}
          </h3>
        </div>
        <span
          className={'chip ' + (hidAttached ? 'soft-ok' : 'soft-bad')}
          style={{ fontSize: 11.5 }}
        >
          <Radio size={12} />
          {hidAttached
            ? 'Lector físico HID: LISTO (esperando escaneo MUNC2...)'
            : 'Módulo QR HID no cargado'}
        </span>
      </div>

      {/* Pantalla de resultado */}
      <div
        className="rounded-2xl p-5 text-center grid place-items-center gap-1.5 min-h-[190px] border border-line transition-all"
        style={screenStyle || { background: 'var(--card2)' }}
        aria-live="assertive"
      >
        {status.state === 'idle' && (
          <>
            <ScanLine size={44} className="text-brand" />
            <div className="font-extrabold text-[17px] mt-1">ESPERANDO ESCANEO MUNC2…</div>
            <div className="text-[12.5px] text-muted max-w-[36ch]">
              Acerca el QR del pasajero al lector físico USB/Bluetooth HID. La lectura se procesa automáticamente al recibir Enter.
            </div>
            <div className="mono text-[11px] text-muted mt-1">
              Unidad {unitId} · Ruta {routeId} · Aforo:{' '}
              {occupancy.aboard != null ? `${occupancy.aboard}/${occupancy.capacity}` : `—/${occupancy.capacity}`}
            </div>
          </>
        )}

        {status.state === 'busy' && (
          <>
            <ScanLine size={44} className="text-brand animate-pulse" />
            <div className="font-extrabold text-[17px] mt-1">{status.title}</div>
            <div className="text-[12.5px] text-muted">{status.sub}</div>
          </>
        )}

        {status.state === 'ok' && (
          <>
            <CheckCircle2 size={50} />
            <div className="font-extrabold text-[24px] tracking-wide leading-tight">
              {status.title}
              {status.offline ? ' (OFFLINE)' : ''}
            </div>
            <div className="font-bold text-[16px]">
              {(status.payload && status.payload.n) || 'Pasajero Movi UNC'}
            </div>
            <div className="flex flex-wrap justify-center gap-1.5 mt-1 text-[11.5px] font-bold">
              <span className="px-2 py-0.5 rounded-lg" style={{ background: 'rgba(255,255,255,.18)' }}>
                CI: {(status.payload && status.payload.c) || '—'}
              </span>
              <span className="px-2 py-0.5 rounded-lg" style={{ background: 'rgba(255,255,255,.18)' }}>
                Perfil: {status.perfil || (status.payload && status.payload.r) || 'GENERAL'}
              </span>
              <span className="px-2 py-0.5 rounded-lg mono" style={{ background: 'rgba(255,255,255,.18)' }}>
                {status.ms} ms
              </span>
              <span className="px-2 py-0.5 rounded-lg inline-flex items-center gap-1" style={{ background: 'rgba(255,255,255,.22)' }}>
                <Users size={12} />
                Aforo {status.aboard}/{status.capacity}
              </span>
            </div>
            <div className="mono text-[11px] opacity-90 mt-1">
              ID: {(status.payload && status.payload.i) || '—'}
              {status.normalized ? ' · Teclado ES normalizado' : ''}
              {status.offline ? ' · En cola local sin señal' : ''}
            </div>
          </>
        )}

        {status.state === 'dup' && (
          <>
            <AlertTriangle size={50} />
            <div className="font-extrabold text-[19px] tracking-wide leading-tight">{status.title}</div>
            <div className="text-[13px] font-semibold opacity-95 max-w-[36ch]">{status.sub}</div>
            <div className="mono text-[11px] opacity-85 mt-1">
              {status.code} · {status.ms} ms
            </div>
          </>
        )}

        {status.state === 'bad' && (
          <>
            <XCircle size={50} />
            <div className="font-extrabold text-[20px] tracking-wide leading-tight">{status.title}</div>
            <div className="text-[13px] font-semibold opacity-95 max-w-[36ch]">{status.sub}</div>
            <div className="mono text-[11px] opacity-85 mt-1">
              Código: {status.code} · {status.ms} ms
            </div>
          </>
        )}
      </div>

      {/* Campo enfocable para tablet Android / pegado manual */}
      <form onSubmit={handleManualSubmit} className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="qr-hid-input" className="lbl flex items-center gap-1.5">
            <Keyboard size={13} />
            Captura HID enfocable / Pegado manual MUNC2
          </label>
          <button
            type="button"
            onClick={focusHidInput}
            className={'chip ' + (inputFocused ? 'soft-ok' : 'bg-soft text-brand')}
            style={{ cursor: 'pointer' }}
          >
            <Keyboard size={12} />
            {inputFocused ? 'Lector físico enfocado' : 'Enfocar lector físico'}
          </button>
        </div>
        <div className="flex gap-2">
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
            className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-line bg-card2 text-[12.5px] mono"
          />
          <button type="submit" className="btn-ghost px-3.5 py-2 text-[12.5px] font-bold flex-none">
            Validar
          </button>
        </div>
      </form>

      {/* Botones de simulación HID real */}
      <div className="grid sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={simulateValidHid}
          className="btn-brand py-2.5 px-3 flex items-center justify-center gap-2 text-[13px]"
        >
          <Play size={15} />
          Simular escaneo lector HID
        </button>
        <button
          type="button"
          onClick={simulateInvalidSignature}
          className="btn-ghost py-2.5 px-3 flex items-center justify-center gap-2 text-[13px]"
        >
          <ShieldAlert size={15} />
          Simular firma inválida
        </button>
      </div>

      {/* Diagnóstico último raw */}
      <div className="rounded-xl bg-card2 border border-line px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
        <div className="min-w-0 flex-1">
          <span className="text-muted font-bold">Último raw HID: </span>
          <span className="mono break-all">{maskRaw(lastRaw)}</span>
        </div>
        {offlineCount > 0 && (
          <span className="chip soft-warn flex-none" style={{ fontSize: 11 }}>
            <WifiOff size={11} />
            {offlineCount} en cola offline
          </span>
        )}
      </div>

      {/* Historial de últimas 10 lecturas */}
      <div className="rounded-2xl border border-line overflow-hidden">
        <div className="lbl px-3 py-2 bg-card2 border-b border-line flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <History size={12} />
            Últimas 10 lecturas HID
          </span>
          <span className="mono text-[11px]">{history.length}/10</span>
        </div>
        <ul className="divide-y divide-[var(--line)] text-[12px] max-h-[210px] overflow-y-auto">
          {history.length === 0 ? (
            <li className="px-3 py-3 text-muted text-center">
              Sin lecturas aún. Usa el lector físico o pulsa “Simular escaneo lector HID”.
            </li>
          ) : (
            history.map((item) => (
              <li key={item.id} className="px-3 py-1.5 flex items-center gap-2 flex-wrap">
                <span className="mono text-muted text-[11px]">{fmtTime(item.ts)}</span>
                <span className="font-bold truncate flex-1 min-w-[110px]">{item.name}</span>
                <span className="mono text-[10.5px] text-muted hidden sm:inline">
                  {String(item.credId).slice(0, 14)}
                </span>
                <span
                  className={
                    'chip ' +
                    (item.kind === 'ok'
                      ? 'soft-ok'
                      : item.kind === 'dup'
                        ? 'soft-warn'
                        : 'soft-bad')
                  }
                  style={{ padding: '1px 7px', fontSize: 10.5 }}
                >
                  {item.kind === 'ok' ? item.code : item.kind === 'dup' ? 'Duplicado' : `Rechazado (${item.code})`}
                </span>
                <span className="mono text-[10.5px] text-muted">{item.ms}ms</span>
              </li>
            ))
          )}
        </ul>
      </div>
    </section>
  );
}
