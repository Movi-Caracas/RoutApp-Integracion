import { useEffect, useRef } from 'react';

interface AiFluidBlobProps {
  active?: boolean;
  speaking?: boolean;
  size?: number;
  className?: string;
}

/** Blob líquido adaptativo al tema (usa variables CSS del tótem). */
export function AiFluidBlob({ active = false, speaking = false, listening = false, size = 96, className = '' }: AiFluidBlobProps & { listening?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--blob-size', `${size}px`);
  }, [size]);

  return (
    <div
      ref={ref}
      className={`ai-fluid-blob ${active ? 'is-active' : ''} ${speaking ? 'is-speaking' : ''} ${listening ? 'is-listening' : ''} ${className}`.trim()}
      aria-hidden="true"
    >
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
        <defs>
          <filter id="laura-gooey" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="10" result="blur" />
            <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 28 -12" result="goo" />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>
      <div className="ai-gooey-shell">
        <div className="ai-gooey-core">
          <span className="blob blob-a" />
          <span className="blob blob-b" />
          <span className="blob blob-c" />
          <span className="blob blob-d" />
          <span className="blob blob-center" />
        </div>
        <span className="blob-ring" />
      </div>
    </div>
  );
}
