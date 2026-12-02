import { useMemo, useState } from 'react';
import type { PasoEmbudo, PuntoDia } from '../types';
import { num, pct, safeMax, shortDay } from '../utils';
import { Empty } from './ui';

type SeriesDef = { key: keyof PuntoDia; label: string; color: string; area?: string };

export function TrendChart({ data }: { data: PuntoDia[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const series: SeriesDef[] = [
    { key: 'eventos', label: 'Eventos', color: '#4DA3FF', area: 'rgba(77,163,255,.18)' },
    { key: 'sesiones', label: 'Sesiones', color: '#3B9EFF', area: 'rgba(59,158,255,.12)' },
    { key: 'usuarios', label: 'Usuarios', color: '#FFBF69', area: 'rgba(255,191,105,.10)' },
  ];
  const W = 760, H = 300, padL = 44, padR = 16, padT = 16, padB = 34;
  const max = useMemo(() => safeMax(data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0))), [data]);
  if (!data.length) return <Empty title="Sin tendencia diaria" detail="Aparecerá cuando haya eventos con fecha en los últimos 14 días." />;

  const x = (i: number) => padL + (i * (W - padL - padR)) / Math.max(1, data.length - 1);
  const y = (v: number) => padT + (1 - (Number(v) || 0) / max) * (H - padT - padB);
  const pathFor = (key: keyof PuntoDia) => data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(2)} ${y(Number(d[key]) || 0).toFixed(2)}`).join(' ');
  const areaFor = (key: keyof PuntoDia) => {
    const top = pathFor(key);
    const last = data.length - 1;
    return `${top} L ${x(last).toFixed(2)} ${(H - padB).toFixed(2)} L ${x(0).toFixed(2)} ${(H - padB).toFixed(2)} Z`;
  };
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((p) => ({ p, v: Math.round(max * (1 - p)), yy: padT + p * (H - padT - padB) }));

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const idx = Math.round(((px - padL) / (W - padL - padR)) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, idx)));
  };

  const hi = hover != null ? data[hover] : null;
  return (
    <div className="ad-chart">
      <div className="ad-legend" aria-label="Leyenda">
        {series.map((s) => <span key={String(s.key)} className="ad-leg"><i style={{ background: s.color }} />{s.label}</span>)}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="ad-svg" onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label="Tendencia diaria de eventos, sesiones y usuarios">
        <defs>
          {series.map((s) => <linearGradient key={String(s.key)} id={`g-${String(s.key)}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={s.area} /><stop offset="100%" stopColor="rgba(0,0,0,0)" /></linearGradient>)}
        </defs>
        {ticks.map((t) => <g key={t.p}><line x1={padL} x2={W - padR} y1={t.yy} y2={t.yy} stroke="rgba(142,166,200,.12)" /><text x={padL - 8} y={t.yy + 4} textAnchor="end" fontSize="10" fill="#8EA6C8">{num(t.v)}</text></g>)}
        {series.map((s) => <path key={`a-${String(s.key)}`} d={areaFor(s.key)} fill={`url(#g-${String(s.key)})`} />)}
        {series.map((s) => <path key={`l-${String(s.key)}`} d={pathFor(s.key)} fill="none" stroke={s.color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />)}
        {hover != null ? <line x1={x(hover)} x2={x(hover)} y1={padT} y2={H - padB} stroke="rgba(142,166,200,.35)" strokeDasharray="4 4" /> : null}
        {data.map((d, i) => {
          const show = i === 0 || i === data.length - 1 || i % Math.ceil(data.length / 7) === 0;
          return show ? <text key={d.dia} x={x(i)} y={H - 10} textAnchor="middle" fontSize="10" fill="#8EA6C8">{shortDay(d.dia)}</text> : null;
        })}
        {hover != null ? series.map((s) => <circle key={`c-${String(s.key)}`} cx={x(hover)} cy={y(Number(data[hover][s.key]) || 0)} r="4" fill={s.color} stroke="#071634" strokeWidth="2" />) : null}
        <rect x={padL} y={padT} width={W - padL - padR} height={H - padT - padB} fill="transparent" />
      </svg>
      <div className="ad-chart-tooltip" aria-live="polite">
        {hi ? (
          <>
            <strong>{hi.dia}</strong>
            <span><i style={{ background: '#4DA3FF' }} />Eventos: {num(hi.eventos)}</span>
            <span><i style={{ background: '#3B9EFF' }} />Sesiones: {num(hi.sesiones)}</span>
            <span><i style={{ background: '#FFBF69' }} />Usuarios: {num(hi.usuarios)}</span>
            <span className="ad-chart-tip-muted">Impresiones: {num(hi.impresiones)} · Clicks: {num(hi.clicks)}</span>
          </>
        ) : <span className="ad-chart-tip-muted">Pasa el cursor sobre la gráfica para ver el detalle por día.</span>}
      </div>
    </div>
  );
}

export function HourChart({ horas }: { horas: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = safeMax(horas);
  const total = horas.reduce((a, b) => a + (Number(b) || 0), 0);
  if (!total) return <Empty title="Sin actividad por hora" detail="Se mostrará cuando se registren eventos con hora." />;
  return (
    <div>
      <div className="ad-hours" onMouseLeave={() => setHover(null)}>
        {horas.map((h, i) => {
          const v = Number(h) || 0;
          const active = hover === i;
          return (
            <div key={i} className={`ad-hour-col${active ? ' active' : ''}`} onMouseEnter={() => setHover(i)}>
              <div className="ad-hour-bar-wrap">
                <div className="ad-hour-bar" style={{ height: `${Math.max(v > 0 ? 6 : 2, (v / max) * 100)}%`, opacity: v > 0 ? 1 : 0.25 }} />
              </div>
              <span className="ad-hour-label">{i % 3 === 0 ? `${i}` : ''}</span>
            </div>
          );
        })}
      </div>
      <div className="ad-chart-tooltip" aria-live="polite">
        {hover != null ? <><strong>{String(hover).padStart(2, '0')}:00 - {String((hover + 1) % 24).padStart(2, '0')}:00</strong><span>{num(horas[hover] || 0)} eventos · {pct((horas[hover] || 0) / Math.max(1, total))} del total</span></> : <span className="ad-chart-tip-muted">Total: {num(total)} eventos distribuidos en 24 horas.</span>}
      </div>
    </div>
  );
}

export function FunnelChart({ steps }: { steps: PasoEmbudo[] }) {
  if (!steps.length) return <Empty title="Sin datos de embudo" detail="El embudo requiere sesiones con eventos de destino, ruta o anuncios." />;
  const max = safeMax(steps.map((s) => s.usuarios));
  return (
    <div className="ad-funnel">
      {steps.map((s, i) => {
        const w = Math.max(4, (Number(s.usuarios) / max) * 100);
        const prev = i > 0 ? steps[i - 1].usuarios : s.usuarios;
        const drop = prev > 0 ? 1 - s.usuarios / prev : 0;
        return (
          <div key={s.paso} className="ad-funnel-row">
            <div className="ad-funnel-label"><span className="ad-funnel-step">{i + 1}</span><span>{s.paso}</span></div>
            <div className="ad-funnel-track">
              <div className="ad-funnel-fill" style={{ width: `${w}%` }}>
                <span>{num(s.usuarios)}</span>
              </div>
            </div>
            <div className="ad-funnel-meta">
              <strong>{pct(i === 0 && !s.tasa ? 1 : s.tasa || 0)}</strong>
              {i > 0 ? <small>{drop > 0 ? `-${pct(drop)}` : 'sin caída'}</small> : <small>base</small>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
