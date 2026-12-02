import type { ReactNode } from 'react';

type Props = {
  label: string;
  value: string | number;
  delta?: { arrow: string; cls: string; val: string; text: string; period?: string } | null;
  hint?: string;
  icon?: ReactNode;
  spark?: number[];
};

export function KPI({ label, value, delta, hint, icon, spark }: Props) {
  return (
    <div className="ad-kpi">
      <div className="ad-kpi-top">
        <div className="ad-kpi-label">{label}</div>
        {icon ? <div className="ad-kpi-icon" aria-hidden="true">{icon}</div> : null}
      </div>
      <div className="ad-kpi-value">{value}</div>
      <div className="ad-kpi-bottom">
        {delta ? <span className={`ad-delta ${delta.cls}`} title={delta.text}>{delta.arrow} {delta.val} <span className="ad-delta-sub">vs {delta.period || 'previo'}</span></span> : <span className="ad-delta flat">{hint || 'Dato actual'}</span>}
        {spark && spark.some((v) => v > 0) ? <Spark values={spark} /> : null}
      </div>
    </div>
  );
}

function Spark({ values }: { values: number[] }) {
  const w = 88; const h = 28; const pad = 2;
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const range = max - min || 1;
  const pts = values.map((v, i) => {
    const x = pad + (i * (w - pad * 2)) / Math.max(1, values.length - 1);
    const y = h - pad - ((v - min) / range) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return (
    <svg className="ad-spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
