export function Gauge({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(1, value || 0));
  const r = 40, c = 2 * Math.PI * r;
  return (
    <svg className="gauge" viewBox="0 0 100 100" role="img" aria-label={label}>
      <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(148,163,184,0.15)" strokeWidth={10} />
      <circle cx="50" cy="50" r={r} fill="none" stroke="#0073FF" strokeWidth={10} strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - pct)} transform="rotate(-90 50 50)" className="gauge-fill" />
      <text x="50" y="47" textAnchor="middle" fontSize="15" fontWeight="800" fill="#e2e8f0">{Math.round(pct * 100)}%</text>
      <text x="50" y="62" textAnchor="middle" fontSize="7" fill="#94a3b8">{label}</text>
    </svg>
  );
}
