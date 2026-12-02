import type { Lang } from '../data/types';
import { SVG_INNER } from '../data/svg';

interface LangToggleProps {
  lang: Lang;
  onToggle: () => void;
  compact?: boolean;
}

export function LangToggle({ lang, onToggle, compact = false }: LangToggleProps) {
  const etiqueta = lang === 'es' ? 'ES → EN' : 'EN → ES';

  if (compact) {
    return (
      <button
        type="button"
        onClick={onToggle}
        className="px-3 py-1.5 rounded-full text-xs font-extrabold border cursor-pointer"
        style={{
          background: 'var(--bg-card)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--accent-cyan)'
        }}
      >
        <span>{etiqueta}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      className="translate-bubble-btn px-3.5 py-2 flex items-center gap-2 cursor-pointer"
      aria-label="Traducir Español / Inglés"
    >
      <svg
        viewBox="0 0 36 32"
        className="w-7 h-6"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        dangerouslySetInnerHTML={{ __html: SVG_INNER.lang }}
      />
      <span
        className="text-xs font-extrabold tracking-wide"
        style={{ color: 'var(--accent-cyan)' }}
      >
        {etiqueta}
      </span>
    </button>
  );
}
