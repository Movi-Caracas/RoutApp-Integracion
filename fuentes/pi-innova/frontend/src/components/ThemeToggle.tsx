import type { Lang } from '../data/types';
import { getI18n } from '../data/i18n';

interface ThemeToggleProps {
  isDayTime: boolean;
  lang: Lang;
  onToggle: () => void;
}

export function ThemeToggle({ isDayTime, lang, onToggle }: ThemeToggleProps) {
  const strokeCol = isDayTime ? '#0f172a' : '#ffffff';
  return (
    <button
      type="button"
      data-tut="theme"
      data-voice-action="tema"
      onClick={onToggle}
      title="Cambiar modo Día / Noche"
      className="mt-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1.5 border transition-all cursor-pointer"
      style={{
        background: 'var(--bg-card)',
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-primary)'
      }}
    >
      <span className="w-3.5 h-3.5 flex items-center justify-center">
        {isDayTime ? (
          <svg
            viewBox="0 0 24 24"
            className="w-3.5 h-3.5"
            fill="none"
            stroke={strokeCol}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="4.5" />
            <line x1="12" y1="2" x2="12" y2="5" />
            <line x1="12" y1="19" x2="12" y2="22" />
            <line x1="4.93" y1="4.93" x2="7.05" y2="7.05" />
            <line x1="16.95" y1="16.95" x2="19.07" y2="19.07" />
            <line x1="2" y1="12" x2="5" y2="12" />
            <line x1="19" y1="12" x2="22" y2="12" />
            <line x1="4.93" y1="19.07" x2="7.05" y2="16.95" />
            <line x1="16.95" y1="7.05" x2="19.07" y2="4.93" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            className="w-3.5 h-3.5"
            fill="none"
            stroke={strokeCol}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        )}
      </span>
      <span>{isDayTime ? getI18n(lang).themeDay : getI18n(lang).themeNight}</span>
    </button>
  );
}
