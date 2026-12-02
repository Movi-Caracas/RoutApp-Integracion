import { useMemo } from 'react';

export interface TechIcon { src: string; alt: string; value?: number }
interface Props { icons: TechIcon[]; centralIcon?: string; label?: string }

/** Variante local de `@lightswind-pro/tech-stack-convergence`. Sin WebGL externo ni CDN. */
export function TechStackConvergence({ icons, centralIcon, label = 'usuarios' }: Props) {
  const W = 520, H = 300, cx = W / 2, cy = H / 2;
  const ring = useMemo(() => icons.map((icon, i) => {
    const n = Math.max(icons.length, 1);
    const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
    const r = Math.min(W, H) * 0.36;
    return { ...icon, x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
  }), [icons]);

  return (
    <svg className="converge" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Convergencia de canales">
      <defs>
        <radialGradient id="hubGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(0,115,255,0.45)" />
          <stop offset="100%" stopColor="rgba(0,115,255,0.05)" />
        </radialGradient>
      </defs>
      {ring.map((node, i) => {
        const mx = (node.x + cx) / 2 + (node.y - cy) * 0.12;
        const my = (node.y + cy) / 2 - (node.x - cx) * 0.12;
        const d = `M ${node.x} ${node.y} Q ${mx} ${my} ${cx} ${cy}`;
        return (
          <g key={i}>
            <path d={d} fill="none" stroke="rgba(0,115,255,0.35)" strokeWidth={1.2} className="converge-link" style={{ animationDelay: `${i * 0.2}s` }} />
            <circle className="converge-spark" r={3} fill="#0073FF" style={{ offsetPath: `path("${d}")`, animationDuration: `${2 + (i % 3) * 0.4}s`, animationDelay: `${i * 0.3}s` }} />
            <circle cx={node.x} cy={node.y} r={16} fill="rgba(15,23,42,0.9)" stroke="rgba(148,163,184,0.4)" />
            {node.src ? <image href={node.src} x={node.x - 12} y={node.y - 12} width={24} height={24} /> : null}
            <text x={node.x} y={node.y + 28} textAnchor="middle" fontSize="10" fill="#e2e8f0">{node.alt}</text>
            {node.value != null ? <text x={node.x} y={node.y + 40} textAnchor="middle" fontSize="9" fontWeight="800" fill="#0073FF">{node.value}</text> : null}
          </g>
        );
      })}
      <circle cx={cx} cy={cy} r={34} fill="url(#hubGrad)" stroke="#0073FF" strokeWidth={1.5} className="hub-pulse" />
      {centralIcon ? <image href={centralIcon} x={cx - 16} y={cy - 16} width={32} height={32} /> : null}
      <text x={cx} y={cy + 50} textAnchor="middle" fontSize="11" fontWeight="800" fill="#0073FF">{label}</text>
    </svg>
  );
}
