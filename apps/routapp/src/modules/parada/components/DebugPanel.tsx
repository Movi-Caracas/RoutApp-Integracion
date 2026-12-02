import { useEffect, useRef, useState } from 'react';
import { getApiLogs, subscribeApiLogs, clearApiLogs, ingestarLogsExternos, type ApiLogEntry } from '../lib/apiDebug';

function fmtTime(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds()).slice(0, 2)}`;
}

export function DebugPanel() {
  const [open, setOpen] = useState(true);
  const [logs, setLogs] = useState<ApiLogEntry[]>([]);
  const [laura, setLaura] = useState<{ active?: boolean } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const ultimoExternoRef = useRef(0);

  useEffect(() => subscribeApiLogs(() => setLogs([...getApiLogs()])), []);
  // Puente con la sesión de OpenCode: trae sus entradas al log de la app.
  useEffect(() => {
    let activo = true;
    const cargar = async () => {
      try {
        const res = await fetch(`/api/debug/logs?desde=${ultimoExternoRef.current}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json() as { entradas?: ApiLogEntry[] };
        const ultimo = ingestarLogsExternos(data.entradas ?? []);
        if (activo && ultimo > ultimoExternoRef.current) ultimoExternoRef.current = ultimo;
      } catch { /* servidor no disponible: reintentar en el próximo sondeo */ }
    };
    void cargar();
    const timer = window.setInterval(() => { void cargar(); }, 2000);
    return () => { activo = false; window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    const onActive = (e: Event) => { setLaura((e as CustomEvent<{ active?: boolean } | null>).detail ?? null); };
    const onToggle = () => setOpen((v) => !v);
    document.addEventListener('totem:laura:active', onActive as EventListener);
    document.addEventListener('totem:debug:toggle', onToggle as EventListener);
    return () => {
      document.removeEventListener('totem:laura:active', onActive as EventListener);
      document.removeEventListener('totem:debug:toggle', onToggle as EventListener);
    };
  }, []);
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [logs]);

  if (!open) {
    return (
      <button type="button" className="debug-panel debug-panel-fab" onClick={() => setOpen(true)} aria-label="Abrir panel de debug">
        <span className="debug-fab-icon" aria-hidden="true" />
        <span>Debug</span>
      </button>
    );
  }

  return (
    <section className="debug-panel glass-panel" aria-label="Panel de debug de la API">
      <header className="debug-panel-head">
        <span className="debug-panel-title">Debug API</span>
        <span className="debug-panel-laara" data-active={!!laura?.active}>
          Laura: {laura?.active ? 'Activa' : 'Inactiva'}
        </span>
        <button type="button" className="debug-panel-btn" onClick={() => clearApiLogs()} title="Limpiar logs">Borrar</button>
        <button type="button" className="debug-panel-btn" onClick={() => setOpen(false)} title="Cerrar">Cerrar</button>
      </header>
      <div className="debug-panel-list" ref={listRef}>
        {logs.length === 0 ? (
          <div className="debug-panel-empty">Sin peticiones registradas.</div>
        ) : (
          logs.map((l) => (
            <div key={l.id} className={`debug-entry ${l.ok ? '' : 'is-error'}`}>
              <div className="debug-entry-head">
                <span className="debug-entry-method">{l.method}</span>
                {l.fuente ? <span className="debug-entry-source" title={`Escrito por ${l.fuente}`}>{l.fuente}</span> : null}
                <span className="debug-entry-url" title={l.url}>{l.url}</span>
                <span className="debug-entry-meta">{fmtTime(l.ts)} · {l.status ? (l.ok ? 'OK' : `Error ${l.status}`) : '…'} · {l.durationMs}ms</span>
              </div>
              {l.error ? <div className="debug-entry-error">{l.error}</div> : null}
              {l.body ? <div className="debug-entry-body">{String(l.body).slice(0, 400)}</div> : null}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
