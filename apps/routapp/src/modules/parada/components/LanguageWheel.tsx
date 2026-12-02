import { useState } from 'react';
import type { Lang } from '../data/types';
import { LANGUAGES } from '../data/i18n';

interface LanguageWheelProps {
  lang: Lang;
  onChange: (lang: Lang) => void;
  compact?: boolean;
}

export function LanguageWheel({ lang, onChange, compact = false }: LanguageWheelProps) {
  const [open, setOpen] = useState(false);
  const actual = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0];

  return (
    <div className="relative">
      <button
        type="button"
        data-tut="lang"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Idioma / Language / 语言 / Язык / زبان / Dil"
        title="Idioma"
        className={`rounded-full font-extrabold border cursor-pointer flex items-center gap-2 ${
          compact ? 'px-3 py-2 text-sm' : 'px-4 py-2.5 text-sm sm:text-base translate-bubble-btn'
        }`}
        style={{
          background: 'var(--bg-card)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--accent-cyan)'
        }}
      >
        <svg
          viewBox="0 0 24 24"
          className="w-5 h-5 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.5 2.5 15 0 18M12 3c-2.5 2.5-2.5 15 0 18" />
        </svg>
        <span className="text-sm sm:text-base font-extrabold tracking-wide">{actual.flag}</span>
        <span className="text-[11px] opacity-70">▾</span>
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label="Idiomas disponibles"
          className="absolute end-0 z-[9999] mt-1 w-44 rounded-xl border p-1 shadow-2xl backdrop-blur"
          style={{ background: 'var(--bg-card-solid)', borderColor: 'var(--border-pill)' }}
        >
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              role="option"
              aria-selected={l.code === lang}
              dir={l.code === 'fa' ? 'rtl' : 'ltr'}
              onClick={() => {
                onChange(l.code);
                setOpen(false);
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{
                background: l.code === lang ? 'var(--accent-cyan)' : 'transparent',
                color: l.code === lang ? '#04101e' : 'var(--text-primary)'
              }}
            >
              <span>{l.label}</span>
              <span className="opacity-70 text-[10px]">{l.flag}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
