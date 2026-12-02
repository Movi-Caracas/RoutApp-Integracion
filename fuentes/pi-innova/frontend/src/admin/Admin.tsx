import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Activity, BarChart3, Clock, Database, Download, Eye, LayoutDashboard,
  LogOut, MapPin, Megaphone, Menu, MousePointerClick, Radio, RefreshCw, Route,
  Search, Shield, TrendingUp, Users, X, AlertTriangle, CheckCircle2, CalendarDays,
} from 'lucide-react';
import { Login } from './components/Login';
import { KPI } from './components/KPI';
import { BarList } from './components/Bars';
import { DataTable } from './components/DataTable';
import { TrendChart, HourChart, FunnelChart } from './components/charts';
import { Panel, PanelHead, Empty, Badge, Skeleton } from './components/ui';
import type { AdminUser, AfinidadSegmento, MetricaAnuncio, MetricaDestino, PerfilUsuario, Persona, Section, Snapshot, TiempoReal } from './types';
import { byId, deltaLabel, formatDate, num, pct, safeMax, seg } from './utils';

const KEY = 'totem.admin.token';
const BASE = import.meta.env.BASE_URL || '/ui/';

type RangoPreset = '1d' | '7d' | '14d' | '30d' | '90d' | 'todo' | 'custom';

const NAV: Array<{ id: Section; label: string; icon: ReactNode; desc: string }> = [
  { id: 'resumen', label: 'Resumen', icon: <LayoutDashboard size={18} />, desc: 'Vista general' },
  { id: 'audiencia', label: 'Audiencia', icon: <Users size={18} />, desc: 'Sesiones y usuarios' },
  { id: 'anuncios', label: 'Anuncios', icon: <Megaphone size={18} />, desc: 'Rendimiento publicitario' },
  { id: 'comportamiento', label: 'Comportamiento', icon: <Activity size={18} />, desc: 'Embudo y actividad' },
  { id: 'destinos', label: 'Destinos', icon: <MapPin size={18} />, desc: 'Rutas y demanda' },
  { id: 'exportar', label: 'Exportación', icon: <Download size={18} />, desc: 'Datos y calidad' },
  { id: 'admin', label: 'Administración', icon: <Shield size={18} />, desc: 'Usuarios y seguridad' },
];

const RANGOS: Array<{ id: RangoPreset; label: string }> = [
  { id: '1d', label: '24h' },
  { id: '7d', label: '7d' },
  { id: '14d', label: '14d' },
  { id: '30d', label: '30d' },
  { id: '90d', label: '90d' },
  { id: 'todo', label: 'Todo' },
  { id: 'custom', label: 'Custom' },
];

export function Admin() {
  const [token, setToken] = useState(sessionStorage.getItem(KEY) || '');
  const [msg, setMsg] = useState('');
  const [data, setData] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [section, setSection] = useState<Section>('resumen');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [totpSetup, setTotpSetup] = useState<any>(null);
  const [totpCode, setTotpCode] = useState('');
  const [adminMsg, setAdminMsg] = useState('');
  const [adminErr, setAdminErr] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [rango, setRango] = useState<RangoPreset>('30d');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [live, setLive] = useState(false);
  const [liveInterval, setLiveInterval] = useState<10 | 15 | 30>(15);
  const [ventanaRT, setVentanaRT] = useState<15 | 30 | 60>(30);
  const [lastUpdate, setLastUpdate] = useState('');
  const pollRef = useRef<number | null>(null);

  function buildQuery(next?: Partial<{ rango: RangoPreset; desde: string; hasta: string; ventanaRT: 15 | 30 | 60 }>) {
    const rg = next?.rango ?? rango;
    const de = next?.desde ?? desde;
    const ha = next?.hasta ?? hasta;
    const vrt = next?.ventanaRT ?? ventanaRT;
    const p = new URLSearchParams();
    if (rg === 'custom') {
      if (de) p.set('desde', de);
      if (ha) p.set('hasta', ha);
      if (!de && !ha) p.set('rango', '30d');
    } else {
      p.set('rango', rg);
    }
    p.set('ventana_rt', `${vrt}m`);
    return p.toString();
  }

  async function load(tok = token, opts?: Partial<{ rango: RangoPreset; desde: string; hasta: string; ventanaRT: 15 | 30 | 60; silent: boolean }>) {
    if (!tok) return;
    if (!opts?.silent) setLoading(true);
    try {
      const qs = buildQuery(opts);
      const r = await fetch(`/api/admin/analitica?${qs}`, { headers: { Authorization: 'Bearer ' + tok } });
      if (!r.ok) throw new Error(String(r.status));
      const d = await r.json();
      setData(d);
      setLastUpdate(new Date().toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      setMsg('');
      if (!opts?.silent) void loadUsers(tok);
    } catch {
      if (!opts?.silent) logout('Sesión expirada. Entra de nuevo.');
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }

  async function loadUsers(tok = token) {
    if (!tok) return;
    try {
      const r = await fetch('/api/admin/users', { headers: { Authorization: 'Bearer ' + tok } });
      if (r.ok) { const d = await r.json(); setUsers(Array.isArray(d.users) ? d.users : []); }
    } catch { /* noop */ }
  }

  useEffect(() => { if (token) void load(token); }, []); // eslint-disable-line

  useEffect(() => {
    if (pollRef.current) { window.clearInterval(pollRef.current); pollRef.current = null; }
    if (live && token) {
      pollRef.current = window.setInterval(() => { void load(token, { silent: true }); }, liveInterval * 1000);
    }
    return () => { if (pollRef.current) { window.clearInterval(pollRef.current); pollRef.current = null; } };
  }, [live, liveInterval, token, rango, desde, hasta, ventanaRT]); // eslint-disable-line

  async function doLogin(u: string, p: string, code: string) {
    setLoginBusy(true);
    try {
      const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: u, clave: p, code }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.token) { setMsg(d.totp_required ? 'Código TOTP requerido.' : 'Credenciales incorrectas.'); return; }
      setMsg(''); setToken(d.token); sessionStorage.setItem(KEY, d.token); void load(d.token);
    } finally { setLoginBusy(false); }
  }

  async function logout(message = '') {
    const tok = token;
    setToken(''); sessionStorage.removeItem(KEY); setData(null); setUsers([]); setTotpSetup(null); setTotpCode(''); setMsg(message); setLive(false);
    try { if (tok) await fetch('/api/admin/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: '{}' }); } catch { /* noop */ }
  }

  async function setupTotp() {
    setAdminMsg(''); setAdminErr('');
    try {
      const r = await fetch('/api/admin/totp/setup', { headers: { Authorization: 'Bearer ' + token } });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setTotpSetup(d); else setAdminErr('No se pudo generar TOTP.');
    } catch { setAdminErr('No se pudo generar TOTP.'); }
  }
  async function confirmTotp() {
    setAdminMsg(''); setAdminErr('');
    try {
      const r = await fetch('/api/admin/totp/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ code: totpCode }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.confirmed) { setAdminMsg('TOTP admin activado correctamente.'); setTotpSetup(null); setTotpCode(''); }
      else setAdminErr('Código TOTP inválido.');
    } catch { setAdminErr('Código TOTP inválido.'); }
  }
  async function clearUsers() {
    if (!confirm('¿Borrar todos los usuarios registrados y sus sesiones? Esta acción no se puede deshacer.')) return;
    setAdminMsg(''); setAdminErr('');
    try {
      const r = await fetch('/api/admin/users/clear', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: '{}' });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setAdminMsg(`Usuarios borrados: ${d.cleared ?? 0}.`); void loadUsers(); void load(); }
      else setAdminErr('No se pudo borrar usuarios.');
    } catch { setAdminErr('No se pudo borrar usuarios.'); }
  }

  function exportar(tipo: string, formato: 'csv' | 'json') {
    setAdminMsg(''); setAdminErr('');
    const qs = buildQuery();
    const url = `/api/admin/export?tipo=${encodeURIComponent(tipo)}&formato=${formato}&${qs}`;
    fetch(url, { headers: { Authorization: 'Bearer ' + token } })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const blob = await r.blob();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `analitica_${tipo}.${formato}`;
        a.click();
        URL.revokeObjectURL(a.href);
      })
      .catch(() => setAdminErr('No se pudo exportar. Verifica la sesión o intenta de nuevo.'));
  }

  const comp = useMemo(() => byId(data), [data]);
  const periodoComp = data?.comparativo_periodo || data?.rango?.etiqueta || 'periodo previo';
  const serie = data?.serie_diaria || [];

  const q = query.trim().toLowerCase();
  const filterText = (v: unknown) => !q || String(v ?? '').toLowerCase().includes(q);

  if (!token || !data) return <Login msg={msg} onLogin={doLogin} busy={loginBusy} />;

  const t = data.totales;
  const calidad = data.calidad_datos;
  const hasData = (t.eventos || 0) > 0;

  return (
    <div className={`ad-shell${sidebarOpen ? ' sidebar-open' : ''}`}>
      <div className="ad-mobile-bar">
        <button className="ad-icon-btn" onClick={() => setSidebarOpen((v) => !v)} aria-expanded={sidebarOpen} aria-controls="ad-sidebar" aria-label={sidebarOpen ? 'Cerrar menú' : 'Abrir menú'}>
          {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
        <div className="ad-mobile-title">Observatorio RutApp</div>
        <button className="ad-icon-btn" onClick={() => load()} disabled={loading} aria-label="Actualizar"><RefreshCw size={18} className={loading ? 'ad-spin' : ''} /></button>
      </div>

      <aside id="ad-sidebar" className={`ad-sidebar${sidebarOpen ? ' open' : ''}`} aria-hidden={!sidebarOpen && typeof window !== 'undefined' ? window.innerWidth < 980 : false}>
        <div className="ad-brand">
          <img className="ad-brand-logo" src={`${BASE}assets/RutApp-Large.png`} alt="RutApp" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
          <div>
            <div className="ad-brand-name">RutApp Parada</div>
            <div className="ad-brand-sub">Observatorio</div>
          </div>
        </div>

        <nav className="ad-nav" aria-label="Secciones del panel">
          {NAV.map((item) => (
            <button key={item.id} className={`ad-nav-item${section === item.id ? ' active' : ''}`} onClick={() => { setSection(item.id); setSidebarOpen(false); }}>
              <span className="ad-nav-icon">{item.icon}</span>
              <span className="ad-nav-text"><span className="ad-nav-label">{item.label}</span><span className="ad-nav-desc">{item.desc}</span></span>
            </button>
          ))}
        </nav>

        <div className="ad-sidebar-foot">
          <div className="ad-side-stat"><span className="ad-live-dot" />{data.beta ? 'Beta + datos reales' : 'Datos reales'}</div>
          <div className="ad-side-meta"><Clock size={13} /> {formatDate(data.generado)}</div>
          <div className="ad-side-meta ad-side-privacy">{data.privacidad}</div>
        </div>
      </aside>
      {sidebarOpen ? <button className="ad-scrim" aria-label="Cerrar menú" onClick={() => setSidebarOpen(false)} /> : null}

      <main className="ad-main">
        <header className="ad-topbar">
          <div className="ad-topbar-left">
            <div className="ad-eyebrow"><BarChart3 size={14} /> Panel de analítica</div>
            <h1>Observatorio de comportamiento</h1>
            <p>Visibilidad real sobre uso, rutas, anuncios y calidad de datos. Sin datos inventados: cada visual se alimenta del snapshot analítico.</p>
          </div>
          <div className="ad-topbar-right">
            <button className="ad-btn ad-btn-ghost ad-menu-toggle" onClick={() => setSidebarOpen((v) => !v)} aria-expanded={sidebarOpen} aria-controls="ad-sidebar"><Menu size={16} /> Menú</button>
            <div className="ad-search">
              <Search size={15} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filtrar tablas por texto…" aria-label="Filtrar tablas por texto" />
              {query ? <button className="ad-search-clear" onClick={() => setQuery('')} aria-label="Limpiar filtro"><X size={14} /></button> : null}
            </div>
            <Badge tone={data.beta ? 'amber' : 'blue'}>{data.beta ? 'Fase beta' : 'Producción'}</Badge>
            <button className="ad-btn ad-btn-ghost" onClick={() => void load()} disabled={loading}><RefreshCw size={16} className={loading ? 'ad-spin' : ''} /> {loading ? 'Actualizando' : 'Actualizar'}</button>
            <button className="ad-btn ad-btn-ghost" onClick={() => logout()}><LogOut size={16} /> Salir</button>
          </div>
        </header>

        <div className="ad-controls-bar">
          <div className="ad-controls-group">
            <span className="ad-controls-label"><CalendarDays size={14} /> Rango</span>
            <div className="ad-seg" role="radiogroup" aria-label="Rango de analítica">
              {RANGOS.map((r) => (
                <button key={r.id} className={`ad-seg-btn${rango === r.id ? ' active' : ''}`} onClick={() => { setRango(r.id); if (r.id !== 'custom') void load(token, { rango: r.id }); }} aria-pressed={rango === r.id}>{r.label}</button>
              ))}
            </div>
            {rango === 'custom' ? (
              <div className="ad-custom-range">
                <input type="date" className="ad-input ad-input-sm" value={desde} onChange={(e) => setDesde(e.target.value)} aria-label="Desde" />
                <span className="ad-muted">a</span>
                <input type="date" className="ad-input ad-input-sm" value={hasta} onChange={(e) => setHasta(e.target.value)} aria-label="Hasta" />
                <button className="ad-btn ad-btn-primary ad-btn-sm" onClick={() => void load(token, { rango: 'custom', desde, hasta })}>Aplicar</button>
              </div>
            ) : null}
          </div>
          <div className="ad-controls-group">
            <span className="ad-controls-label"><Radio size={14} /> Tiempo real</span>
            <button className={`ad-btn ad-btn-sm ${live ? 'ad-btn-live' : 'ad-btn-ghost'}`} onClick={() => setLive((v) => !v)} aria-pressed={live}>
              <span className={`ad-live-dot ${live ? 'active' : ''}`} /> {live ? 'En vivo' : 'Pausado'}
            </button>
            <select className="ad-input ad-input-sm ad-select" value={liveInterval} onChange={(e) => setLiveInterval(Number(e.target.value) as 10 | 15 | 30)} aria-label="Intervalo de actualización">
              <option value={10}>10s</option>
              <option value={15}>15s</option>
              <option value={30}>30s</option>
            </select>
            <select className="ad-input ad-input-sm ad-select" value={ventanaRT} onChange={(e) => { const v = Number(e.target.value) as 15 | 30 | 60; setVentanaRT(v); void load(token, { ventanaRT: v, silent: true }); }} aria-label="Ventana tiempo real">
              <option value={15}>Ventana 15m</option>
              <option value={30}>Ventana 30m</option>
              <option value={60}>Ventana 60m</option>
            </select>
            <span className="ad-update-status"><Clock size={13} /> {lastUpdate ? `Actualizado ${lastUpdate}` : formatDate(data.generado)}</span>
          </div>
        </div>

        {data.beta ? <div className="ad-notice ad-notice-amber"><AlertTriangle size={16} /><div><strong>Fase beta activa.</strong> El snapshot incluye eventos de verificación beta ({num(t.eventos_beta)}). Las métricas reales se muestran tal como existen en la base analítica.</div></div> : null}
        {adminMsg ? <div className="ad-notice ad-notice-blue"><CheckCircle2 size={16} /><div>{adminMsg}</div></div> : null}
        {adminErr ? <div className="ad-notice ad-notice-red"><AlertTriangle size={16} /><div>{adminErr}</div></div> : null}
        {!hasData ? <div className="ad-notice ad-notice-blue"><Database size={16} /><div><strong>Aún no hay eventos suficientes.</strong> El panel está conectado al snapshot real; los bloques mostrarán estados vacíos hasta recibir datos.</div></div> : null}

        {loading && !data ? <LoadingGrid /> : null}

        {section === 'resumen' && <Resumen data={data} comp={comp} serie={serie} periodoComp={periodoComp} />}
        {section === 'audiencia' && <Audiencia data={data} comp={comp} serie={serie} periodoComp={periodoComp} q={q} filterText={filterText} />}
        {section === 'anuncios' && <Anuncios data={data} q={q} filterText={filterText} />}
        {section === 'comportamiento' && <Comportamiento data={data} q={q} filterText={filterText} />}
        {section === 'destinos' && <Destinos data={data} q={q} filterText={filterText} />}
        {section === 'exportar' && <Exportar data={data} onExport={exportar} />}
        {section === 'admin' && <Administracion data={data} users={users} onClear={clearUsers} onSetupTotp={setupTotp} onConfirmTotp={confirmTotp} totpSetup={totpSetup} totpCode={totpCode} setTotpCode={setTotpCode} q={q} filterText={filterText} />}

        <footer className="ad-footer">
          <span><Database size={14} /> {num(calidad.eventos_totales)} eventos · {num(calidad.eventos_validos)} válidos · {num(calidad.dias_con_datos)} días con datos</span>
          <span>Tipos: {calidad.tipos_detectados?.length ? calidad.tipos_detectados.join(', ') : '—'}</span>
          <span>Actualizado: {formatDate(data.generado)}</span>
        </footer>
      </main>
    </div>
  );
}

function LoadingGrid() {
  return <div className="ad-kpi-grid">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="ad-kpi"><Skeleton h={12} w="40%" /><Skeleton h={34} w="70%" /><Skeleton h={12} w="55%" /></div>)}</div>;
}

function KpiIcon({ children }: { children: ReactNode }) { return <span className="ad-kpi-icon-glyph">{children}</span>; }

function TiempoRealPanel({ rt }: { rt?: TiempoReal }) {
  if (!rt) return null;
  const maxMin = safeMax((rt.minutos || []).map((m) => m.eventos), 1);
  return (
    <section className="ad-section">
      <Panel>
        <PanelHead
          title="Tiempo real"
          sub={`Ventana móvil de ${rt.ventana_minutos} min. Útil para observar comportamiento en vivo sin datos inventados.`}
          right={<Badge tone={rt.eventos > 0 ? 'blue' : 'neutral'}>{rt.eventos > 0 ? 'Actividad detectada' : 'Sin actividad reciente'}</Badge>}
        />
        <div className="ad-kpi-grid ad-kpi-grid-4" style={{ marginBottom: 14 }}>
          <KPI label="Eventos recientes" value={num(rt.eventos)} hint={`Últimos ${rt.ventana_minutos} min`} icon={<KpiIcon><Activity size={16} /></KpiIcon>} />
          <KPI label="Usuarios activos" value={num(rt.usuarios_activos)} hint="Ventana reciente" icon={<KpiIcon><Users size={16} /></KpiIcon>} />
          <KPI label="Sesiones" value={num(rt.sesiones)} hint="Ventana reciente" icon={<KpiIcon><TrendingUp size={16} /></KpiIcon>} />
          <KPI label="Eventos / min" value={rt.eventos_por_minuto.toLocaleString('es-VE', { maximumFractionDigits: 2 })} hint={rt.ultimo_evento ? `Último: ${formatDate(rt.ultimo_evento)}` : 'Sin eventos'} icon={<KpiIcon><Clock size={16} /></KpiIcon>} />
        </div>
        <div className="ad-grid ad-grid-3" style={{ marginBottom: 0 }}>
          <div>
            <div className="ad-panel-sub" style={{ marginBottom: 8 }}>Eventos por minuto</div>
            <div className="ad-rt-bars" aria-label="Eventos por minuto">
              {(rt.minutos || []).slice(-30).map((m) => (
                <div key={m.minuto} className="ad-rt-bar-col" title={`${m.minuto}: ${m.eventos} eventos`}>
                  <div className="ad-rt-bar" style={{ height: `${Math.max(2, (m.eventos / maxMin) * 100)}%`, opacity: m.eventos > 0 ? 1 : 0.25 }} />
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="ad-panel-sub" style={{ marginBottom: 8 }}>Tipos recientes</div>
            {(rt.por_tipo || []).length ? <BarList items={(rt.por_tipo || []).slice(0, 6)} labelKey="canal" valueKey="eventos" fmt={(v, it) => `${num(v)} ev · ${num(it.usuarios)} usr`} color="#3b9eff" /> : <Empty title="Sin tipos recientes" detail="Aparecerán cuando lleguen eventos en la ventana." />}
          </div>
          <div>
            <div className="ad-panel-sub" style={{ marginBottom: 8 }}>Anuncios / destinos recientes</div>
            {(rt.anuncios || []).length || (rt.destinos || []).length ? (
              <div className="ad-metrics">
                {(rt.anuncios || []).slice(0, 3).map((a) => <div key={`a-${a.id}`} className="ad-metric-row"><span className="ad-metric-k">Anuncio: {a.titulo || a.id}</span><span className="ad-metric-v">{num(a.eventos)} ev</span></div>)}
                {(rt.destinos || []).slice(0, 3).map((d) => <div key={`d-${d.id}`} className="ad-metric-row"><span className="ad-metric-k">Destino: {d.nombre || d.id}</span><span className="ad-metric-v">{num(d.eventos)} ev</span></div>)}
              </div>
            ) : <Empty title="Sin anuncios/destinos recientes" />}
          </div>
        </div>
      </Panel>
    </section>
  );
}

function Resumen({ data, comp, serie, periodoComp }: { data: Snapshot; comp: Record<string, any>; serie: any[]; periodoComp: string }) {
  const t = data.totales;
  const spark = (key: 'sesiones' | 'eventos' | 'usuarios' | 'clicks' | 'impresiones') => (data.serie_diaria || []).map((d) => Number(d[key]) || 0);
  const hasHours = (data.horas || []).some((h) => h > 0);
  return (
    <>
      <TiempoRealPanel rt={data.tiempo_real} />
      <section className="ad-section">
        <div className="ad-section-head">
          <div><h2>Resumen ejecutivo</h2><p>Indicadores clave del rango seleccionado, con comparación contra el periodo anterior equivalente.</p></div>
          <div className="ad-section-actions"><Badge tone="blue">{data.rango?.etiqueta || 'Rango'}</Badge><Badge tone="neutral">{num(t.eventos)} eventos</Badge></div>
        </div>
        <div className="ad-kpi-grid">
          <KPI label="Usuarios activos" value={num(t.usuarios_activos)} delta={deltaLabel(comp.usuarios, periodoComp)} icon={<KpiIcon><Users size={16} /></KpiIcon>} spark={spark('usuarios')} />
          <KPI label="Sesiones" value={num(t.sesiones)} delta={deltaLabel(comp.sesiones, periodoComp)} icon={<KpiIcon><Activity size={16} /></KpiIcon>} spark={spark('sesiones')} />
          <KPI label="Eventos" value={num(t.eventos)} delta={deltaLabel(comp.eventos, periodoComp)} icon={<KpiIcon><BarChart3 size={16} /></KpiIcon>} spark={spark('eventos')} />
          <KPI label="CTR anuncios" value={pct(t.ctr)} delta={deltaLabel(comp.ctr, periodoComp)} icon={<KpiIcon><MousePointerClick size={16} /></KpiIcon>} spark={spark('clicks')} />
          <KPI label="Permanencia media" value={seg(t.permanencia_ms)} hint={`vs ${periodoComp}`} icon={<KpiIcon><Clock size={16} /></KpiIcon>} />
          <KPI label="Retención" value={pct(t.retencion)} hint="Usuarios recurrentes" icon={<KpiIcon><TrendingUp size={16} /></KpiIcon>} />
        </div>
      </section>

      <section className="ad-grid ad-grid-2-1">
        <Panel>
          <PanelHead title="Tendencia diaria" sub="Eventos, sesiones y usuarios reales dentro del rango seleccionado." right={<Badge tone="neutral">{data.rango?.etiqueta || ''}</Badge>} />
          <TrendChart data={serie} />
        </Panel>
        <Panel>
          <PanelHead title="Actividad por hora" sub="Distribución real de eventos por franja horaria (0-23) en el rango." />
          <HourChart horas={data.horas || []} />
          <div className="ad-mini-stats">
            <MiniStat label="Pico" value={hasHours ? `${(data.horas || []).indexOf(Math.max(...(data.horas || [])))}:00` : '—'} />
            <MiniStat label="Eventos/hora pico" value={hasHours ? num(Math.max(...(data.horas || []))) : '—'} />
            <MiniStat label="Búsquedas" value={num(t.busquedas)} />
          </div>
        </Panel>
      </section>

      <section className="ad-grid ad-grid-3">
        <Panel>
          <PanelHead title="Embudo de conversión" sub="Usuarios reales por etapa del recorrido en el rango." />
          <FunnelChart steps={data.embudo || []} />
        </Panel>
        <Panel>
          <PanelHead title="Interacción y salud" sub="Métricas operativas extraídas de eventos reales." />
          <MetricRows rows={[
            ['Impresiones', num(t.impresiones)],
            ['Vistas', num(t.vistas)],
            ['Clics / info', num(t.clicks)],
            ['Duración media sesión', seg(t.duracion_sesion_ms)],
            ['Interacciones UI', num(t.interacciones_ui)],
            ['Errores UI', num(t.errores_ui)],
            ['Cobertura destinos', num(t.cobertura_destinos)],
          ]} />
        </Panel>
        <Panel>
          <PanelHead title="Calidad de datos" sub="Transparencia sobre la base analítica disponible." />
          <MetricRows rows={[
            ['Eventos totales', num(data.calidad_datos.eventos_totales)],
            ['Eventos válidos', num(data.calidad_datos.eventos_validos)],
            ['Días con datos', num(data.calidad_datos.dias_con_datos)],
            ['Primer evento', formatDate(data.calidad_datos.primer_evento)],
            ['Último evento', formatDate(data.calidad_datos.ultimo_evento)],
          ]} />
          <div className="ad-tag-wrap">
            {(data.calidad_datos.tipos_detectados || []).length ? data.calidad_datos.tipos_detectados.map((tp) => <span key={tp} className="ad-tag">{tp}</span>) : <span className="ad-muted">Sin tipos detectados</span>}
          </div>
        </Panel>
      </section>
    </>
  );
}

function Audiencia({ data, comp, serie, periodoComp, q, filterText }: { data: Snapshot; comp: Record<string, any>; serie: any[]; periodoComp: string; q: string; filterText: (v: unknown) => boolean }) {
  const t = data.totales;
  const canales = (data.canales || []).filter((c) => filterText(c.canal));
  const cohortes = data.cohortes || [];
  const personas = (data.personas || []).filter((p) => filterText(p.etiqueta) || filterText(p.destino_top) || filterText(p.tipo_top));
  const secciones = (data.secciones || []).filter((s) => filterText(s.seccion));
  return (
    <>
      <section className="ad-section">
        <div className="ad-section-head"><div><h2>Audiencia y sesiones</h2><p>Composición de usuarios, frecuencia, actividad y distribución temporal basada en eventos reales del rango.</p></div></div>
        <div className="ad-kpi-grid ad-kpi-grid-4">
          <KPI label="Usuarios registrados" value={num(t.usuarios_registrados)} hint="Total en sistema" icon={<KpiIcon><Users size={16} /></KpiIcon>} />
          <KPI label="Usuarios activos" value={num(t.usuarios_activos)} delta={deltaLabel(comp.usuarios, periodoComp)} icon={<KpiIcon><Activity size={16} /></KpiIcon>} />
          <KPI label="Duración media sesión" value={seg(t.duracion_sesion_ms)} hint={`vs ${periodoComp}`} icon={<KpiIcon><Clock size={16} /></KpiIcon>} />
          <KPI label="Retención" value={pct(t.retencion)} hint="Recurrentes / activos" icon={<KpiIcon><TrendingUp size={16} /></KpiIcon>} />
        </div>
      </section>

      <section className="ad-grid ad-grid-2-1">
        <Panel>
          <PanelHead title="Tendencia de audiencia" sub="Serie diaria real de sesiones, usuarios y eventos." right={<Badge tone="neutral">{data.rango?.etiqueta || ''}</Badge>} />
          <TrendChart data={serie} />
        </Panel>
        <Panel>
          <PanelHead title="Cohortes por sesiones" sub="Frecuencia de retorno observada." />
          {cohortes.length ? <BarList items={cohortes} labelKey="etiqueta" valueKey="usuarios" fmt={(v) => `${num(v)} usuarios`} color="var(--blue)" /> : <Empty title="Sin cohortes" />}
        </Panel>
      </section>

      <section className="ad-grid ad-grid-2">
        <Panel>
          <PanelHead title="Canales / tipos de evento" sub="Volumen y usuarios por canal registrado." />
          {canales.length ? <BarList items={canales.slice(0, 10)} labelKey="canal" valueKey="eventos" fmt={(v, it) => `${num(v)} ev · ${num(it.usuarios)} usr`} color="#4DA3FF" /> : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin canales'} />}
        </Panel>
        <Panel>
          <PanelHead title="Secciones UI" sub="Interacciones por sección cuando el evento incluye `seccion`." />
          {secciones.length ? <BarList items={secciones.slice(0, 10)} labelKey="seccion" valueKey="eventos" fmt={(v, it) => `${num(v)} ev · ${num(it.usuarios)} usr`} color="#7C9CFF" /> : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin secciones registradas'} detail="Aparecerá cuando los eventos incluyan la propiedad seccion." />}
        </Panel>
      </section>

      <section className="ad-section">
        <Panel>
          <PanelHead title="Segmentos / personas" sub="Segmentación automática basada en comportamiento observado." />
          {personas.length ? (
            <DataTable<Persona>
              cols={[
                { key: 'etiqueta', label: 'Segmento', sortable: true, get: (r) => r.etiqueta },
                { key: 'usuarios', label: 'Usuarios', align: 'right', sortable: true, get: (r) => r.usuarios, render: (r) => num(r.usuarios) },
                { key: 'destino', label: 'Destino top', sortable: true, get: (r) => r.destino_top || '—' },
                { key: 'tipo', label: 'Tipo top', sortable: true, get: (r) => r.tipo_top || '—' },
                { key: 'actividad', label: 'Actividad', align: 'right', sortable: true, get: (r) => r.actividad, render: (r) => pct(r.actividad) },
                { key: 'ctr', label: 'CTR', align: 'right', sortable: true, get: (r) => r.ctr, render: (r) => pct(r.ctr) },
                { key: 'perm', label: 'Tiempo', align: 'right', sortable: true, get: (r) => r.permanencia_ms, render: (r) => seg(r.permanencia_ms) },
              ]}
              rows={personas}
              rowKey={(r, i) => `${r.etiqueta}-${i}`}
            />
          ) : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin segmentos/personas'} />}
        </Panel>
      </section>
    </>
  );
}


function Anuncios({ data, q, filterText }: { data: Snapshot; q: string; filterText: (v: unknown) => boolean }) {
  const anuncios = (data.anuncios || []).filter((a) => filterText(a.titulo) || filterText(a.id) || filterText(a.categoria));
  const tipos = data.tipos || [];
  const afinidad = (data.afinidad || []).filter((a) => filterText(a.segmento) || filterText(a.categoria_top) || filterText(a.destino_top) || filterText(a.anuncio_top));
  const t = data.totales;
  const topCtr = [...anuncios].sort((a, b) => b.ctr - a.ctr)[0];
  const topPerm = [...anuncios].sort((a, b) => b.permanencia_ms - a.permanencia_ms)[0];
  return (
    <>
      <section className="ad-section">
        <div className="ad-section-head"><div><h2>Rendimiento de anuncios</h2><p>Métricas reales por anuncio, categoría y afinidad. CTR, permanencia y cobertura de usuarios.</p></div></div>
        <div className="ad-kpi-grid ad-kpi-grid-4">
          <KPI label="Impresiones" value={num(t.impresiones)} hint="Total anuncios" icon={<KpiIcon><Eye size={16} /></KpiIcon>} />
          <KPI label="Clics / info" value={num(t.clicks)} hint="Interacciones" icon={<KpiIcon><MousePointerClick size={16} /></KpiIcon>} />
          <KPI label="Mejor CTR" value={topCtr ? pct(topCtr.ctr) : '—'} hint={topCtr?.titulo || 'Sin datos'} icon={<KpiIcon><TrendingUp size={16} /></KpiIcon>} />
          <KPI label="Mayor permanencia" value={topPerm ? seg(topPerm.permanencia_ms) : '—'} hint={topPerm?.titulo || 'Sin datos'} icon={<KpiIcon><Clock size={16} /></KpiIcon>} />
        </div>
      </section>

      <section className="ad-section">
        <Panel>
          <PanelHead title="Detalle por anuncio" sub="Tabla ordenable con indicadores visuales. Fuente: snapshot.anuncios." right={q ? <Badge tone="blue">Filtro: {q}</Badge> : undefined} />
          {anuncios.length ? (
            <DataTable<MetricaAnuncio>
              cols={[
                { key: 'titulo', label: 'Anuncio', sortable: true, get: (r) => r.titulo || r.id, render: (r) => <div className="ad-cell-main"><strong>{r.titulo || r.id}</strong><small>{r.id}</small></div> },
                { key: 'cat', label: 'Categoría', sortable: true, get: (r) => r.categoria || '—', render: (r) => <span className="ad-tag">{r.categoria || '—'}</span> },
                { key: 'imp', label: 'Impr.', align: 'right', sortable: true, get: (r) => r.impresiones, render: (r) => num(r.impresiones) },
                { key: 'vistas', label: 'Vistas', align: 'right', sortable: true, get: (r) => r.vistas, render: (r) => num(r.vistas) },
                { key: 'clicks', label: 'Clics/Info', align: 'right', sortable: true, get: (r) => r.clicks, render: (r) => num(r.clicks) },
                { key: 'ctr', label: 'CTR', align: 'right', sortable: true, get: (r) => r.ctr, render: (r) => <InlineBar value={r.ctr} max={safeMax(anuncios.map((a) => a.ctr), 0.01)} label={pct(r.ctr)} color="var(--blue)" /> },
                { key: 'perm', label: 'Permanencia', align: 'right', sortable: true, get: (r) => r.permanencia_ms, render: (r) => <InlineBar value={r.permanencia_ms} max={safeMax(anuncios.map((a) => a.permanencia_ms), 1)} label={seg(r.permanencia_ms)} color="#7C9CFF" /> },
                { key: 'usr', label: 'Usuarios', align: 'right', sortable: true, get: (r) => r.usuarios, render: (r) => num(r.usuarios) },
              ]}
              rows={anuncios}
              rowKey={(r) => r.id}
            />
          ) : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin anuncios con datos'} />}
        </Panel>
      </section>

      <section className="ad-grid ad-grid-2">
        <Panel>
          <PanelHead title="CTR por tipo" sub="Eficacia comparada por categoría de anuncio." />
          {tipos.length ? <BarList items={[...tipos].sort((a,b)=>b.ctr-a.ctr)} labelKey="categoria" valueKey="ctr" fmt={(v, it) => `${pct(v)} · ${num(it.clicks)} clics`} color="var(--blue)" /> : <Empty title="Sin tipos de anuncio" />}
        </Panel>
        <Panel>
          <PanelHead title="Permanencia por tipo" sub="Tiempo medio de atención por categoría." />
          {tipos.length ? <BarList items={[...tipos].sort((a,b)=>b.permanencia_ms-a.permanencia_ms)} labelKey="categoria" valueKey="permanencia_ms" fmt={(v) => seg(v)} color="#7C9CFF" /> : <Empty title="Sin tipos de anuncio" />}
        </Panel>
      </section>

      <section className="ad-section">
        <Panel>
          <PanelHead title="Afinidad por segmento" sub="Señales reales para orientar recomendaciones: categoría, destino y anuncio top." />
          {afinidad.length ? (
            <DataTable<AfinidadSegmento>
              cols={[
                { key: 'seg', label: 'Segmento', sortable: true, get: (r) => r.segmento },
                { key: 'usr', label: 'Usuarios', align: 'right', sortable: true, get: (r) => r.usuarios, render: (r) => num(r.usuarios) },
                { key: 'cat', label: 'Categoría top', sortable: true, get: (r) => r.categoria_top || '—' },
                { key: 'dest', label: 'Destino top', sortable: true, get: (r) => r.destino_top || '—' },
                { key: 'ad', label: 'Anuncio top', sortable: true, get: (r) => r.anuncio_top || '—' },
                { key: 'ctr', label: 'CTR', align: 'right', sortable: true, get: (r) => r.ctr, render: (r) => pct(r.ctr) },
                { key: 'perm', label: 'Tiempo', align: 'right', sortable: true, get: (r) => r.permanencia_ms, render: (r) => seg(r.permanencia_ms) },
                { key: 'conf', label: 'Confianza', align: 'right', sortable: true, get: (r) => r.confianza, render: (r) => <Confidence value={r.confianza} /> },
              ]}
              rows={afinidad}
              rowKey={(r, i) => `${r.segmento}-${i}`}
            />
          ) : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin datos de afinidad'} />}
        </Panel>
      </section>
    </>
  );
}

function Comportamiento({ data, q, filterText }: { data: Snapshot; q: string; filterText: (v: unknown) => boolean }) {
  const canales = (data.canales || []).filter((c) => filterText(c.canal));
  const secciones = (data.secciones || []).filter((s) => filterText(s.seccion));
  const personas = (data.personas || []).filter((p) => filterText(p.etiqueta) || filterText(p.destino_top) || filterText(p.tipo_top));
  const t = data.totales;
  return (
    <>
      <section className="ad-section">
        <div className="ad-section-head"><div><h2>Comportamiento y embudo</h2><p>Cómo navegan los usuarios, dónde interactúan y en qué etapa convierten.</p></div></div>
        <div className="ad-kpi-grid ad-kpi-grid-4">
          <KPI label="Búsquedas" value={num(t.busquedas)} hint="Intención activa" icon={<KpiIcon><Search size={16} /></KpiIcon>} />
          <KPI label="Interacciones UI" value={num(t.interacciones_ui)} hint="Eventos de interfaz" icon={<KpiIcon><Activity size={16} /></KpiIcon>} />
          <KPI label="Errores UI" value={num(t.errores_ui)} hint={t.errores_ui > 0 ? 'Revisar experiencia' : 'Sin errores reportados'} icon={<KpiIcon><AlertTriangle size={16} /></KpiIcon>} />
          <KPI label="Duración sesión" value={seg(t.duracion_sesion_ms)} hint="Promedio real" icon={<KpiIcon><Clock size={16} /></KpiIcon>} />
        </div>
      </section>

      <section className="ad-grid ad-grid-2-1">
        <Panel>
          <PanelHead title="Embudo de comportamiento" sub="Conversión por etapas reales de usuario." />
          <FunnelChart steps={data.embudo || []} />
        </Panel>
        <Panel>
          <PanelHead title="Resumen de conversión" sub="Tasas calculadas desde el embudo del snapshot." />
          {data.embudo?.length ? <EmbudoSummary steps={data.embudo} /> : <Empty title="Sin embudo" />}
        </Panel>
      </section>

      <section className="ad-grid ad-grid-2">
        <Panel>
          <PanelHead title="Eventos por canal" sub="Volumen real por tipo/canal." />
          {canales.length ? <BarList items={canales.slice(0, 12)} labelKey="canal" valueKey="eventos" fmt={(v, it) => `${num(v)} · ${num(it.usuarios)} usr`} color="#4DA3FF" /> : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin canales'} />}
        </Panel>
        <Panel>
          <PanelHead title="Interacción por sección" sub="Dónde se concentra la actividad de UI." />
          {secciones.length ? <BarList items={secciones.slice(0, 12)} labelKey="seccion" valueKey="eventos" fmt={(v, it) => `${num(v)} · ${num(it.usuarios)} usr`} color="#3b9eff" /> : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin secciones'} detail="Los eventos deben incluir `seccion` para poblar este bloque." />}
        </Panel>
      </section>

      <section className="ad-section">
        <Panel>
          <PanelHead title="Personas / segmentos" sub="Perfiles de comportamiento detectados por el snapshot." />
          {personas.length ? (
            <DataTable<Persona>
              cols={[
                { key: 'etiqueta', label: 'Segmento', sortable: true, get: (r) => r.etiqueta },
                { key: 'desc', label: 'Descripción', get: (r) => r.descripcion || '—', render: (r) => <span className="ad-muted">{r.descripcion || '—'}</span> },
                { key: 'usuarios', label: 'Usuarios', align: 'right', sortable: true, get: (r) => r.usuarios, render: (r) => num(r.usuarios) },
                { key: 'dest', label: 'Destino top', sortable: true, get: (r) => r.destino_top || '—' },
                { key: 'tipo', label: 'Tipo top', sortable: true, get: (r) => r.tipo_top || '—' },
                { key: 'ctr', label: 'CTR', align: 'right', sortable: true, get: (r) => r.ctr, render: (r) => pct(r.ctr) },
                { key: 'perm', label: 'Tiempo', align: 'right', sortable: true, get: (r) => r.permanencia_ms, render: (r) => seg(r.permanencia_ms) },
              ]}
              rows={personas}
              rowKey={(r, i) => `${r.etiqueta}-${i}`}
            />
          ) : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin personas'} />}
        </Panel>
      </section>
    </>
  );
}

function Destinos({ data, q, filterText }: { data: Snapshot; q: string; filterText: (v: unknown) => boolean }) {
  const destinos = (data.destinos || []).filter((d) => filterText(d.nombre) || filterText(d.id));
  const totalVisitas = destinos.reduce((a, d) => a + (d.visitas || 0), 0);
  const totalRutas = destinos.reduce((a, d) => a + (d.rutas || 0), 0);
  return (
    <>
      <section className="ad-section">
        <div className="ad-section-head"><div><h2>Destinos y rutas</h2><p>Demanda real por destino: visitas, rutas solicitadas, usuarios y participación.</p></div></div>
        <div className="ad-kpi-grid ad-kpi-grid-4">
          <KPI label="Destinos con datos" value={num(destinos.length)} hint={`Cobertura: ${num(data.totales.cobertura_destinos)}`} icon={<KpiIcon><MapPin size={16} /></KpiIcon>} />
          <KPI label="Visitas" value={num(totalVisitas)} hint="Suma visible" icon={<KpiIcon><Eye size={16} /></KpiIcon>} />
          <KPI label="Rutas solicitadas" value={num(totalRutas)} hint="Intención de desplazamiento" icon={<KpiIcon><Route size={16} /></KpiIcon>} />
          <KPI label="Conversión visita→ruta" value={totalVisitas > 0 ? pct(totalRutas / totalVisitas) : '—'} hint="Sobre destinos visibles" icon={<KpiIcon><TrendingUp size={16} /></KpiIcon>} />
        </div>
      </section>

      <section className="ad-grid ad-grid-2">
        <Panel>
          <PanelHead title="Ranking por visitas" sub="Destinos más consultados con participación." />
          {destinos.length ? <BarList items={[...destinos].sort((a,b)=>b.visitas-a.visitas).slice(0,10)} labelKey="nombre" valueKey="visitas" fmt={(v, it) => `${num(v)} · ${pct(it.share)}`} color="var(--blue)" /> : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin destinos'} />}
        </Panel>
        <Panel>
          <PanelHead title="Ranking por rutas" sub="Dónde los usuarios piden cálculo de ruta." />
          {destinos.length ? <BarList items={[...destinos].sort((a,b)=>b.rutas-a.rutas).slice(0,10)} labelKey="nombre" valueKey="rutas" fmt={(v, it) => `${num(v)} rutas · ${num(it.usuarios)} usr`} color="#7C9CFF" /> : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin destinos'} />}
        </Panel>
      </section>

      <section className="ad-section">
        <Panel>
          <PanelHead title="Mapa de demanda" sub="Posición relativa real por lat/lng del snapshot. Tamaño = visitas, anillo = rutas." />
          {destinos.length ? <DemandMap destinos={destinos} /> : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin destinos con coordenadas/datos'} />}
        </Panel>
      </section>

      <section className="ad-section">
        <Panel>
          <PanelHead title="Detalle de destinos" sub="Tabla ordenable por demanda, usuarios, rutas y share." />
          {destinos.length ? (
            <DataTable<MetricaDestino>
              cols={[
                { key: 'nombre', label: 'Destino', sortable: true, get: (r) => r.nombre || r.id, render: (r) => <div className="ad-cell-main"><strong>{r.nombre || r.id}</strong><small>{r.id}</small></div> },
                { key: 'visitas', label: 'Visitas', align: 'right', sortable: true, get: (r) => r.visitas, render: (r) => num(r.visitas) },
                { key: 'usuarios', label: 'Usuarios', align: 'right', sortable: true, get: (r) => r.usuarios, render: (r) => num(r.usuarios) },
                { key: 'rutas', label: 'Rutas', align: 'right', sortable: true, get: (r) => r.rutas, render: (r) => num(r.rutas) },
                { key: 'share', label: 'Share', align: 'right', sortable: true, get: (r) => r.share, render: (r) => <InlineBar value={r.share} max={safeMax(destinos.map((d) => d.share), 0.01)} label={pct(r.share)} color="var(--blue)" /> },
                { key: 'conv', label: 'Visita→Ruta', align: 'right', sortable: true, get: (r) => r.visitas > 0 ? r.rutas / r.visitas : 0, render: (r) => pct(r.visitas > 0 ? r.rutas / r.visitas : 0) },
              ]}
              rows={destinos}
              rowKey={(r) => r.id}
            />
          ) : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin destinos'} />}
        </Panel>
      </section>
    </>
  );
}

function Exportar({ data, onExport }: { data: Snapshot; onExport: (tipo: string, formato: 'csv' | 'json') => void }) {
  const items: Array<{ tipo: string; titulo: string; desc: string; icon: ReactNode }> = [
    { tipo: 'resumen', titulo: 'Resumen ejecutivo', desc: 'KPIs agregados del snapshot actual para reportes rápidos.', icon: <BarChart3 size={18} /> },
    { tipo: 'serie', titulo: 'Serie diaria', desc: 'Tendencia diaria de sesiones, eventos, usuarios, impresiones y clicks.', icon: <Activity size={18} /> },
    { tipo: 'anuncios', titulo: 'Anuncios', desc: 'Rendimiento por anuncio con CTR, permanencia y usuarios.', icon: <Megaphone size={18} /> },
    { tipo: 'destinos', titulo: 'Destinos', desc: 'Visitas, rutas, usuarios y share por destino.', icon: <MapPin size={18} /> },
    { tipo: 'usuarios', titulo: 'Usuarios seudónimos', desc: 'Perfiles analíticos agregados sin identidad personal.', icon: <Users size={18} /> },
    { tipo: 'eventos', titulo: 'Eventos crudos', desc: 'Log de eventos seudonimizado para auditoría o BI externo.', icon: <Database size={18} /> },
  ];
  const c = data.calidad_datos;
  return (
    <>
      <section className="ad-section">
        <div className="ad-section-head"><div><h2>Exportación y calidad de datos</h2><p>Descargas protegidas por sesión admin. Los archivos provienen del snapshot/eventos reales.</p></div></div>
        <div className="ad-export-grid">
          {items.map((it) => (
            <div key={it.tipo} className="ad-export-card">
              <div className="ad-export-icon">{it.icon}</div>
              <div className="ad-export-body">
                <h4>{it.titulo}</h4>
                <p>{it.desc}</p>
              </div>
              <div className="ad-export-actions">
                <button className="ad-btn ad-btn-primary ad-btn-sm" onClick={() => onExport(it.tipo, 'csv')}>CSV</button>
                <button className="ad-btn ad-btn-ghost ad-btn-sm" onClick={() => onExport(it.tipo, 'json')}>JSON</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="ad-grid ad-grid-2">
        <Panel>
          <PanelHead title="Calidad de datos" sub="Estado real de la base analítica usada por el dashboard." />
          <MetricRows rows={[
            ['Eventos totales', num(c.eventos_totales)],
            ['Eventos válidos', num(c.eventos_validos)],
            ['Días con datos', num(c.dias_con_datos)],
            ['Primer evento', formatDate(c.primer_evento)],
            ['Último evento', formatDate(c.ultimo_evento)],
            ['Privacidad', data.privacidad || '—'],
          ]} />
          <div className="ad-tag-wrap" style={{ marginTop: 12 }}>
            {(c.tipos_detectados || []).length ? c.tipos_detectados.map((t) => <span key={t} className="ad-tag">{t}</span>) : <span className="ad-muted">No hay tipos detectados.</span>}
          </div>
        </Panel>
        <Panel>
          <PanelHead title="Cobertura del snapshot" sub="Conteo de entidades disponibles para visualización y exportación." />
          <MetricRows rows={[
            ['Usuarios registrados', num(data.totales.usuarios_registrados)],
            ['Usuarios activos', num(data.totales.usuarios_activos)],
            ['Anuncios en snapshot', num((data.anuncios || []).length)],
            ['Destinos en snapshot', num((data.destinos || []).length)],
            ['Filas en serie diaria', num((data.serie_diaria || []).length)],
            ['Segmentos de afinidad', num((data.afinidad || []).length)],
            ['Perfiles seudónimos', num((data.usuarios || []).length)],
          ]} />
        </Panel>
      </section>
    </>
  );
}

function Administracion({ data, users, onClear, onSetupTotp, onConfirmTotp, totpSetup, totpCode, setTotpCode, q, filterText }: { data: Snapshot; users: AdminUser[]; onClear: () => void; onSetupTotp: () => void; onConfirmTotp: () => void; totpSetup: any; totpCode: string; setTotpCode: (v: string) => void; q: string; filterText: (v: unknown) => boolean }) {
  const filteredUsers = users.filter((u) => filterText(u.name) || filterText(u.id));
  const perfiles = (data.usuarios || []).filter((u) => filterText(u.id) || filterText(u.segmento) || filterText(u.destino_top) || filterText(u.anuncio_top));
  return (
    <>
      <section className="ad-section">
        <div className="ad-section-head"><div><h2>Administración</h2><p>Gestión operativa: usuarios registrados, seguridad TOTP y perfiles analíticos seudónimos.</p></div></div>
        <div className="ad-admin-actions">
          <button className="ad-btn ad-btn-ghost" onClick={onSetupTotp}><Shield size={16} /> Configurar TOTP admin</button>
          <button className="ad-btn ad-btn-danger" onClick={onClear}><AlertTriangle size={16} /> Borrar todos los usuarios</button>
        </div>

        {totpSetup ? (
          <div className="ad-totp-card">
            <div>
              <h4>Activar TOTP admin</h4>
              <p className="ad-muted">Escanea el código QR con tu app autenticadora y confirma el código de 6 dígitos.</p>
              {totpSetup.qr_png_data_url ? <img src={totpSetup.qr_png_data_url} alt="QR TOTP admin" width={180} height={180} className="ad-totp-qr" /> : null}
              <div className="ad-totp-confirm">
                <input value={totpCode} onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Código 6 dígitos" inputMode="numeric" className="ad-input" />
                <button className="ad-btn ad-btn-primary" onClick={onConfirmTotp}>Confirmar</button>
              </div>
            </div>
            {totpSetup.otpauth_uri ? <div className="ad-totp-uri"><span className="ad-muted">URI otpauth</span><code>{totpSetup.otpauth_uri}</code></div> : null}
          </div>
        ) : null}
      </section>

      <section className="ad-section">
        <Panel>
          <PanelHead title="Usuarios registrados" sub="Datos administrativos reales. Esta tabla es independiente de la analítica seudonimizada." right={<Badge tone="neutral">{num(filteredUsers.length)} visibles</Badge>} />
          {filteredUsers.length ? (
            <DataTable<AdminUser>
              cols={[
                { key: 'name', label: 'Nombre', sortable: true, get: (r) => r.name },
                { key: 'id', label: 'ID', sortable: true, get: (r) => r.id, render: (r) => <code className="ad-code">{r.id}</code> },
                { key: 'created', label: 'Creado', sortable: true, get: (r) => r.created_at || '', render: (r) => formatDate(r.created_at) },
                { key: 'totp', label: 'TOTP', sortable: true, get: (r) => r.totp_confirmed ? 1 : 0, render: (r) => r.totp_confirmed ? <Badge tone="blue">Sí</Badge> : <Badge tone="neutral">No</Badge> },
                { key: 'face', label: 'Face ID', sortable: true, get: (r) => r.face_id_enabled ? 1 : 0, render: (r) => r.face_id_enabled ? <Badge tone="blue">Sí</Badge> : <Badge tone="neutral">No</Badge> },
              ]}
              rows={filteredUsers}
              rowKey={(r) => r.id}
            />
          ) : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin usuarios registrados'} detail="Cuando existan usuarios registrados, aparecerán aquí." />}
        </Panel>
      </section>

      <section className="ad-section">
        <Panel>
          <PanelHead title="Perfiles analíticos seudónimos" sub="Comportamiento agregado por usuario seudonimizado, sin identidad personal." right={<Badge tone="neutral">{num(perfiles.length)} perfiles</Badge>} />
          {perfiles.length ? (
            <DataTable<PerfilUsuario>
              cols={[
                { key: 'id', label: 'Usuario', sortable: true, get: (r) => r.id, render: (r) => <code className="ad-code">{r.id}</code> },
                { key: 'seg', label: 'Segmento', sortable: true, get: (r) => r.segmento || '—' },
                { key: 'ses', label: 'Sesiones', align: 'right', sortable: true, get: (r) => r.sesiones, render: (r) => num(r.sesiones) },
                { key: 'evt', label: 'Eventos', align: 'right', sortable: true, get: (r) => r.eventos, render: (r) => num(r.eventos) },
                { key: 'dest', label: 'Destino top', sortable: true, get: (r) => r.destino_top || '—' },
                { key: 'ad', label: 'Anuncio top', sortable: true, get: (r) => r.anuncio_top || '—' },
                { key: 'ctr', label: 'CTR', align: 'right', sortable: true, get: (r) => r.ctr, render: (r) => pct(r.ctr) },
                { key: 'perm', label: 'Tiempo', align: 'right', sortable: true, get: (r) => r.permanencia_ms, render: (r) => seg(r.permanencia_ms) },
                { key: 'ult', label: 'Última', sortable: true, get: (r) => r.ultima || '', render: (r) => formatDate(r.ultima) },
              ]}
              rows={perfiles}
              rowKey={(r, i) => `${r.id}-${i}`}
            />
          ) : <Empty title={q ? 'Sin resultados para el filtro' : 'Sin perfiles analíticos'} />}
        </Panel>
      </section>
    </>
  );
}

/* ---------- helpers ---------- */

function MetricRows({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <div className="ad-metrics">
      {rows.map(([k, v]) => (
        <div key={String(k)} className="ad-metric-row"><span className="ad-metric-k">{k}</span><span className="ad-metric-v">{v}</span></div>
      ))}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: ReactNode }) {
  return <div className="ad-mini-stat"><span>{label}</span><strong>{value}</strong></div>;
}

function InlineBar({ value, max, label, color }: { value: number; max: number; label: string; color: string }) {
  const w = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="ad-inline-bar">
      <span className="ad-inline-bar-label">{label}</span>
      <span className="ad-inline-bar-track"><span className="ad-inline-bar-fill" style={{ width: `${w}%`, background: color }} /></span>
    </div>
  );
}

function Confidence({ value }: { value: number }) {
  const v = Number(value) || 0;
  const tone = v >= 0.7 ? 'var(--success)' : v >= 0.4 ? 'var(--amber)' : '#8EA6C8';
  return <InlineBar value={v} max={1} label={pct(v)} color={tone} />;
}

function EmbudoSummary({ steps }: { steps: Array<{ paso: string; usuarios: number; tasa: number }> }) {
  const first = steps[0]?.usuarios || 0;
  return (
    <div className="ad-metrics">
      {steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1].usuarios : s.usuarios;
        const drop = prev > 0 ? 1 - s.usuarios / prev : 0;
        return (
          <div key={s.paso} className="ad-metric-row">
            <span className="ad-metric-k">{i + 1}. {s.paso}</span>
            <span className="ad-metric-v">{num(s.usuarios)} <small className="ad-muted">({pct(s.tasa)} total{i > 0 ? ` · -${pct(drop)} paso` : ''})</small></span>
          </div>
        );
      })}
      {first > 0 ? <div className="ad-metric-row"><span className="ad-metric-k">Conversión total</span><span className="ad-metric-v">{pct((steps[steps.length - 1]?.usuarios || 0) / first)}</span></div> : null}
    </div>
  );
}

function DemandMap({ destinos }: { destinos: MetricaDestino[] }) {
  const pts = destinos.filter((d) => Number.isFinite(d.lat) && Number.isFinite(d.lng) && (d.lat !== 0 || d.lng !== 0));
  if (!pts.length) return <Empty title="Sin coordenadas de destinos" detail="Los destinos no tienen lat/lng válidos en el snapshot." />;
  const lats = pts.map((p) => p.lat); const lngs = pts.map((p) => p.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const pad = 36; const W = 720; const H = 360;
  const dx = maxLng - minLng || 1; const dy = maxLat - minLat || 1;
  const x = (lng: number) => pad + ((lng - minLng) / dx) * (W - pad * 2);
  const y = (lat: number) => H - pad - ((lat - minLat) / dy) * (H - pad * 2);
  const maxV = safeMax(pts.map((p) => p.visitas), 1);
  const maxR = safeMax(pts.map((p) => p.rutas), 1);
  return (
    <div className="ad-demand-map">
      <svg viewBox={`0 0 ${W} ${H}`} className="ad-svg" role="img" aria-label="Mapa de demanda por destino">
        <defs>
          <radialGradient id="dm-bg" cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="rgba(0,115,255,.10)" /><stop offset="100%" stopColor="rgba(0,115,255,0)" /></radialGradient>
        </defs>
        <rect x="0" y="0" width={W} height={H} fill="url(#dm-bg)" rx="16" />
        {[0.2,0.4,0.6,0.8].map((p) => <g key={p}><line x1={pad} x2={W-pad} y1={pad + (H-pad*2)*p} y2={pad + (H-pad*2)*p} stroke="rgba(142,166,200,.10)" /><line x1={pad + (W-pad*2)*p} x2={pad + (W-pad*2)*p} y1={pad} y2={H-pad} stroke="rgba(142,166,200,.10)" /></g>)}
        {pts.map((p) => {
          const cx = x(p.lng), cy = y(p.lat);
          const r = 6 + (p.visitas / maxV) * 22;
          const rr = 4 + (p.rutas / maxR) * 10;
          return (
            <g key={p.id}>
              <circle cx={cx} cy={cy} r={r} fill="rgba(0,115,255,.18)" stroke="rgba(77,163,255,.55)" />
              <circle cx={cx} cy={cy} r={rr} fill="rgba(59,158,255,.22)" stroke="rgba(59,158,255,.7)" />
              <text x={cx} y={cy - r - 6} textAnchor="middle" fontSize="10" fill="#DCE9FF">{p.nombre || p.id}</text>
            </g>
          );
        })}
      </svg>
      <div className="ad-legend"><span className="ad-leg"><i style={{ background: 'rgba(77,163,255,.8)' }} />Tamaño exterior: visitas</span><span className="ad-leg"><i style={{ background: 'rgba(59,158,255,.8)' }} />Círculo interior: rutas</span></div>
    </div>
  );
}
