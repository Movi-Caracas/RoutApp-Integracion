export function PersonaCard({ p }: { p: any }) {
  return (
    <div className="persona">
      <div className="tag">{p.usuarios} usuarios</div>
      <h3>{p.etiqueta}</h3>
      <p className="muted">{p.descripcion}</p>
      <div className="row"><span>Lugar top</span><span>{p.destino_top || '—'}</span></div>
      <div className="row"><span>Anuncio</span><span>{p.tipo_top || '—'}</span></div>
      <div className="row"><span>Actividad</span><span>{p.actividad}</span></div>
      <div className="row"><span>Clic / impresión</span><span>{pct(p.ctr)}</span></div>
      <div className="row"><span>Tiempo medio</span><span>{seg(p.permanencia_ms)}</span></div>
    </div>
  );
}
function pct(x: number) { return (Math.round((x || 0) * 1000) / 10) + '%'; }
function seg(ms: number) { return ((ms || 0) / 1000).toFixed(1) + 's'; }
