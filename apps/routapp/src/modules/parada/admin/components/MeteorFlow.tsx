import { useRef } from 'react';
import { AnimatedMeteorsLink } from './AnimatedMeteorsLink';

export function MeteorFlow({ source = 'Anuncio', target = 'Conversión', value }: { source?: string; target?: string; value?: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<HTMLSpanElement>(null);
  const targetRef = useRef<HTMLSpanElement>(null);
  return (
    <div className="meteor-section card" ref={containerRef}>
      <span className="node" ref={sourceRef}>{source}{value != null ? ` · ${value}` : ''}</span>
      <span className="node" ref={targetRef}>{target}</span>
      <AnimatedMeteorsLink
        containerRef={containerRef}
        sourceRef={sourceRef}
        targetRef={targetRef}
        curvature={40}
        meteorCount={3}
        duration={3}
        bidirectional
        enableSplash
        themePreset="cyber-neon"
      />
    </div>
  );
}
