import type { ReactNode } from 'react';

export function Panel({ className = '', children }: { className?: string; children: ReactNode }) {
  return <section className={`ad-panel ${className}`.trim()}>{children}</section>;
}

export function PanelHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="ad-panel-head">
      <div>
        <h3 className="ad-panel-title">{title}</h3>
        {sub ? <p className="ad-panel-sub">{sub}</p> : null}
      </div>
      {right ? <div className="ad-panel-right">{right}</div> : null}
    </div>
  );
}

export function Empty({ title = 'Sin datos suficientes', detail = 'Este bloque se llenará cuando existan eventos reales para esta métrica.' }: { title?: string; detail?: string }) {
  return (
    <div className="ad-empty" role="status">
      <div className="ad-empty-icon" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none"><path d="M4 19h16M7 16V9m5 7V5m5 11v-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
      </div>
      <div className="ad-empty-title">{title}</div>
      <div className="ad-empty-detail">{detail}</div>
    </div>
  );
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'blue' | 'success' | 'amber' | 'red'; children: ReactNode }) {
  return <span className={`ad-badge ad-badge-${tone}`}>{children}</span>;
}

export function Skeleton({ h = 16, w = '100%', radius = 8 }: { h?: number; w?: number | string; radius?: number }) {
  return <div className="ad-skel" style={{ height: h, width: w, borderRadius: radius }} aria-hidden="true" />;
}
