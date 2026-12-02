export function Sparkline({ data, color = '#0073FF' }: { data: number[]; color?: string }) {
  const w = 120, h = 28;
  const max = Math.max(1, ...data), min = Math.min(0, ...data);
  const span = (max - min) || 1;
  const pts = data.map((v, i) => `${(i / Math.max(1, data.length - 1)) * w},${h - ((v - min) / span) * h}`).join(' ');
  return <svg className="sparkline" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none"><polyline points={pts} fill="none" stroke={color} strokeWidth={1.5} /></svg>;
}
