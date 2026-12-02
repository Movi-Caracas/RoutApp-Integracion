import { useMemo, useState } from 'react';

export type Col<T> = {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  get?: (row: T) => string | number | null | undefined;
  render?: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number;
};

export function DataTable<T>({ cols, rows, rowKey, empty }: { cols: Col<T>[]; rows: T[]; rowKey: (row: T, i: number) => string | number; empty?: React.ReactNode }) {
  const [sortKey, setSortKey] = useState<string>('');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');

  const sorted = useMemo(() => {
    if (!sortKey) return rows;
    const col = cols.find((c) => c.key === sortKey);
    if (!col) return rows;
    const getVal = col.sortValue || col.get || (() => '');
    const copy = [...rows];
    copy.sort((a, b) => {
      const va = getVal(a); const vb = getVal(b);
      const na = typeof va === 'number' ? va : Number.NaN;
      const nb = typeof vb === 'number' ? vb : Number.NaN;
      let cmp = 0;
      if (!Number.isNaN(na) && !Number.isNaN(nb)) cmp = na - nb;
      else cmp = String(va ?? '').localeCompare(String(vb ?? ''), 'es', { numeric: true, sensitivity: 'base' });
      return dir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [rows, cols, sortKey, dir]);

  function onSort(k: string, sortable?: boolean) {
    if (!sortable) return;
    if (sortKey === k) setDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(k); setDir('desc'); }
  }

  if (!rows.length) return <>{empty || null}</>;

  return (
    <div className="ad-table-wrap">
      <table className="ad-table">
        <thead>
          <tr>
            {cols.map((c) => {
              const active = sortKey === c.key;
              return (
                <th key={c.key} className={`${c.align === 'right' ? 'num' : ''} ${c.sortable ? 'sortable' : ''} ${active ? 'sorted' : ''}`} onClick={() => onSort(c.key, c.sortable)}>
                  <span>{c.label}{c.sortable ? <i className="ad-sort">{active ? (dir === 'asc' ? '↑' : '↓') : '↕'}</i> : null}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, i) => (
            <tr key={rowKey(row, i)}>
              {cols.map((c) => {
                const content = c.render ? c.render(row) : (c.get ? c.get(row) : null);
                return <td key={c.key} className={c.align === 'right' ? 'num' : ''}>{content as any}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
