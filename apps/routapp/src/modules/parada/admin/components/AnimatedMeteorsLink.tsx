import { useEffect, useRef, useState } from 'react';

export type MeteorTheme = 'cyber-neon' | 'cosmic-fire' | 'azure-matrix' | 'solar-flare' | 'amethyst-shadow' | 'ice-aurora';

interface Props {
  containerRef: React.RefObject<HTMLElement | null>;
  sourceRef: React.RefObject<HTMLElement | null>;
  targetRef: React.RefObject<HTMLElement | null>;
  curvature?: number;
  meteorCount?: number;
  duration?: number;
  bidirectional?: boolean;
  enableSplash?: boolean;
  themePreset?: MeteorTheme;
}

const THEMES: Record<MeteorTheme, { meteor: string; trail: string; splash: string }> = {
  'cyber-neon': { meteor: '#0073FF', trail: 'rgba(0,115,255,0.55)', splash: '#0073FF' },
  'cosmic-fire': { meteor: '#fb7185', trail: 'rgba(251,113,133,0.55)', splash: '#fbbf24' },
  'azure-matrix': { meteor: '#3b9eff', trail: 'rgba(59,158,255,0.55)', splash: '#0073FF' },
  'solar-flare': { meteor: '#fbbf24', trail: 'rgba(251,191,36,0.55)', splash: '#fb7185' },
  'amethyst-shadow': { meteor: '#c084fc', trail: 'rgba(192,132,252,0.55)', splash: '#a855f7' },
  'ice-aurora': { meteor: '#7dd3fc', trail: 'rgba(125,211,252,0.55)', splash: '#e0f2fe' }
};

/** Variante local de `@lightswind-pro/animated-meteors-link`. Sin Framer Motion ni CDN. */
export function AnimatedMeteorsLink({
  containerRef, sourceRef, targetRef, curvature = 0, meteorCount = 1,
  duration = 3, bidirectional = false, enableSplash = true, themePreset = 'cyber-neon'
}: Props) {
  const [paths, setPaths] = useState<{ d: string; rev: string; id: number }[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const theme = THEMES[themePreset] ?? THEMES['cyber-neon'];
  const key = useRef(0);

  useEffect(() => {
    const measure = () => {
      const c = containerRef.current, a = sourceRef.current, b = targetRef.current;
      if (!c || !a || !b) return;
      const cr = c.getBoundingClientRect();
      const ar = a.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      const sx = ar.left + ar.width / 2 - cr.left, sy = ar.top + ar.height / 2 - cr.top;
      const tx = br.left + br.width / 2 - cr.left, ty = br.top + br.height / 2 - cr.top;
      const mx = (sx + tx) / 2, my = (sy + ty) / 2 + curvature;
      const d = `M ${sx} ${sy} Q ${mx} ${my} ${tx} ${ty}`;
      const rev = `M ${tx} ${ty} Q ${mx} ${my} ${sx} ${sy}`;
      setPaths([{ d, rev, id: key.current++ }]);
      setSize({ w: cr.width, h: cr.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (containerRef.current) ro.observe(containerRef.current);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [containerRef, sourceRef, targetRef, curvature]);

  if (!paths.length) return null;
  const p = paths[0];
  const meteors = Array.from({ length: Math.max(1, meteorCount) }, (_, i) => i);

  return (
    <svg className="meteor-link" width={size.w} height={size.h} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' }} aria-hidden="true">
      {meteors.map((m) => (
        <g key={m}>
          <path d={p.d} fill="none" stroke={theme.trail} strokeWidth={1.2} opacity={0.45} />
          {bidirectional ? <path d={p.rev} fill="none" stroke={theme.trail} strokeWidth={1.2} opacity={0.45} /> : null}
          <circle r={3} fill={theme.meteor} className="meteor" style={{
            offsetPath: `path("${p.d}")`, offsetDistance: `${(m / Math.max(1, meteorCount)) * 100}%`,
            animationDuration: `${duration}s`, animationDelay: `${m * (duration / Math.max(1, meteorCount))}s`
          }} />
          {bidirectional ? <circle r={3} fill={theme.meteor} className="meteor meteor-rev" style={{
            offsetPath: `path("${p.rev}")`, offsetDistance: `${(m / Math.max(1, meteorCount)) * 100}%`,
            animationDuration: `${duration}s`, animationDelay: `${m * (duration / Math.max(1, meteorCount))}s`
          }} /> : null}
          {enableSplash ? <circle className="meteor-splash" cx={0} cy={0} r={4} fill={theme.splash} style={{ animationDuration: `${duration}s`, animationDelay: `${m * (duration / Math.max(1, meteorCount))}s`, offsetPath: `path("${p.d}")`, offsetDistance: '100%' }} /> : null}
        </g>
      ))}
    </svg>
  );
}
