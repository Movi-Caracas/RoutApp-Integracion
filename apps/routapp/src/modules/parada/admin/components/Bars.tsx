import { safeMax } from '../utils';
import { Empty } from './ui';

type Props = {
  items: any[];
  labelKey: string;
  valueKey: string;
  fmt?: (v: number, it: any) => string;
  color?: string;
  maxItems?: number;
  emptyTitle?: string;
};

export function BarList({ items, labelKey, valueKey, fmt, color = 'var(--blue)', maxItems, emptyTitle }: Props) {
  const rows = (maxItems ? items.slice(0, maxItems) : items).filter(Boolean);
  if (!rows.length) return <Empty title={emptyTitle || 'Sin datos'} detail="No hay registros reales para mostrar en este bloque." />;
  const max = safeMax(rows.map((it) => Number(it[valueKey]) || 0));
  return (
    <div className="ad-bar-list">
      {rows.map((it, i) => {
        const v = Number(it[valueKey]) || 0;
        const label = String(it[labelKey] ?? '—');
        return (
          <div className="ad-bar-row" key={`${label}-${i}`}>
            <div className="ad-bar-label" title={label}>{label}</div>
            <div className="ad-bar-track"><div className="ad-bar-fill" style={{ width: `${(v / max) * 100}%`, background: `linear-gradient(90deg, ${color}, color-mix(in srgb, ${color} 65%, white))` }} /></div>
            <div className="ad-bar-val">{fmt ? fmt(v, it) : v}</div>
          </div>
        );
      })}
    </div>
  );
}
