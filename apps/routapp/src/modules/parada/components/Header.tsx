import type { Lang } from '../data/types';
import { getI18n } from '../data/i18n';
import { Logo } from './Logo';
import { WeatherIcon } from './WeatherIcon';
import { ThemeToggle } from './ThemeToggle';
import { LanguageWheel } from './LanguageWheel';

interface HeaderProps {
  lang: Lang;
  hora: string;
  isDayTime: boolean;
  onToggleTheme: () => void;
  onChangeLang?: (lang: Lang) => void;
}

export function Header({ lang, hora, isDayTime, onToggleTheme, onChangeLang }: HeaderProps) {
  const t = getI18n(lang);
  return (
    <header className="header-shell shrink-0">
      <div className="nx-header-grid">
        <div className="nx-weather">
          <span className="nx-weather-icon" aria-hidden="true">
            <WeatherIcon isDay={isDayTime} />
          </span>
          <span className="nx-weather-copy">
            <strong className="nx-num">{isDayTime ? '26°C' : '21°C'}</strong>
            <small>{isDayTime ? t.weatherLocation : t.weatherLocationNight}</small>
          </span>
        </div>

        <div className="nx-logo-wrap">
          <Logo />
        </div>

        <div className="nx-head-actions">
          <button
            type="button"
            className="nx-search-btn"
            onClick={() => document.dispatchEvent(new CustomEvent('totem:command'))}
            aria-label={lang === 'en' ? 'Search destinations, stops and events' : 'Buscar destinos, paradas y eventos'}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.2-3.2" />
            </svg>
            <span>{lang === 'en' ? 'Search' : 'Buscar'}</span>
            <kbd>⌘K</kbd>
          </button>

          <div className="nx-clock nx-num text-right">
            {hora}
            <small>{lang === 'en' ? 'Local time' : 'Hora local'}</small>
          </div>

          {onChangeLang ? <LanguageWheel lang={lang} onChange={onChangeLang} compact /> : null}

          <ThemeToggle isDayTime={isDayTime} lang={lang} onToggle={onToggleTheme} />
        </div>
      </div>
    </header>
  );
}
