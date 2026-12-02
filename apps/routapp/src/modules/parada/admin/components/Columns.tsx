export function Columns({ horas }: { horas: number[] }) {
  const max = Math.max(1, ...horas);
  return (
    <>
      <div className="cols">
        {horas.map((h, i) => <div key={i} className={`col${h === max ? ' on' : ''}`} title={`${i}h: ${h}`} style={{ height: `${(100 * h / max).toFixed(1)}%` }} />)}
      </div>
      <div className="col-labels">{horas.map((_, i) => <span key={i}>{i}</span>)}</div>
    </>
  );
}
