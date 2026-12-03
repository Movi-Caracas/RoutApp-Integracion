import type { Lang } from '../data/types';
import { getI18n } from '../data/i18n';
import { stopImage } from '../lib/stopImages';
import { TransportLogos } from './TransportLogos';
import { EventsCarousel } from './EventsCarousel';

type TransportType = 'metro' | 'metrobus' | 'bus';

interface HomeViewProps {
  lang: Lang;
  userName?: string;
  onOpenDestination: (destId: string) => void;
  onShowTransport: (tipo: TransportType) => void;
  onOpenNetwork: () => void;
  onOpenEvent: (eventId: string) => void;
}

interface DestBtnProps {
  id: string;
  label: string;
  alt?: boolean;
  image: string;
  onOpen: (id: string) => void;
}

function DestBtn({ id, label, alt, image, onOpen }: DestBtnProps) {
  return (
    <button
      type="button"
      onClick={() => onOpen(id)}
      className={`dest-pill${alt ? ' alt-accent' : ''}`}
    >
      <span className="dest-pill-media" aria-hidden="true">
        <img src={stopImage({ image })} alt="" loading="lazy" decoding="async" />
      </span>
      <span className="dest-pill-label">{label}</span>
      <span className="dest-pill-arrow" aria-hidden="true">↗</span>
    </button>
  );
}

const DESTINATIONS: Array<{ id: string; label: string; alt?: boolean; image: string }> = [
  { id: 'chacao', label: 'CHACAO', image: 'assets/places/chacaito.webp' },
  { id: 'plaza_venezuela', label: 'PLAZA VENEZUELA', alt: true, image: 'assets/places/plaza-venezuela.webp' },
  { id: 'la_hoyada', label: 'LA HOYADA', alt: true, image: 'assets/places/parque-central.webp' },
  { id: 'sabana_grande', label: 'SABANA GRANDE', image: 'assets/places/sabana-grande.webp' },
  { id: 'las_mercedes', label: 'LAS MERCEDES', alt: true, image: 'assets/places/c-c-paseo-las-mercedes.webp' },
  { id: 'ucv', label: 'UCV', image: 'assets/places/ucv.webp' },
  { id: 'coche', label: 'COCHE', image: 'assets/places/coche.webp' },
  { id: 'los_simbolos', label: 'LOS SÍMBOLOS', alt: true, image: 'assets/places/los-simbolos.webp' },
  { id: 'el_valle', label: 'EL VALLE', alt: true, image: 'assets/places/el-valle.webp' }
];

export function HomeView({
  lang,
  userName,
  onOpenDestination,
  onShowTransport,
  onOpenNetwork,
  onOpenEvent
}: HomeViewProps) {
  const t = getI18n(lang);
  const firstName = (userName || '').trim().split(/\s+/)[0] || '';
  const greeting = firstName ? t.greetingTitle.replace(/[!！]+$/u, `, ${firstName}!`) : t.greetingTitle;

  return (
    <section className="nx-home">
      <div className="nx-panel nx-hero-card">
        <div className="nx-hero-copy">
          <span className="nx-eyebrow">
            {t.currentTotem}
            <i className="nx-online-dot" aria-hidden="true" />
          </span>
          <h1 className="nx-title nx-hero-title">{greeting}</h1>
          <p className="nx-hero-sub">{t.greetingSubtitle}</p>
        </div>
        <div className="nx-hero-symbol" aria-hidden="true">
          <span>CARACAS</span>
          <strong>10° 30′ N</strong>
          <small>66° 54′ O</small>
        </div>
      </div>

      <div className="nx-home-grid">
        <div className="nx-panel nx-section nx-dest-section" data-tut="dest" data-voice-action="destinos">
          <div className="nx-section-head">
            <div>
              <span className="nx-eyebrow nx-dest-eyebrow">
                <svg className="nx-dest-eyebrow-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z" />
                  <circle cx="12" cy="10" r="2.5" />
                </svg>
                {lang === 'en' ? 'Zones' : 'Zonas'}
              </span>
              <h2 className="nx-section-title nx-dest-title">{t.legendDest}</h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => document.dispatchEvent(new CustomEvent('totem:command'))}
            style={{ minHeight: '52px' }}
            className="w-full mb-3 flex items-center gap-3 px-4 py-3 rounded-2xl border border-white/20 bg-white/10 hover:bg-white/15 text-left transition-all cursor-pointer"
          >
            <svg className="w-5 h-5 opacity-70 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <span className="flex-1 text-sm opacity-90 truncate">
              {lang === 'en' ? 'Search any place, stop or one of Caracas’ 280 bus routes…' : 'Buscar cualquier lugar, parada o una de las 280 rutas de Caracas…'}
            </span>
            <kbd className="ml-auto text-xs opacity-70">⌘K</kbd>
          </button>

          <div className="nx-dest-grid">
            {DESTINATIONS.map((dest) => (
              <DestBtn
                key={dest.id}
                {...dest}
                onOpen={onOpenDestination}
              />
            ))}
          </div>

          <div className="nx-section-foot">
            <button
              type="button"
              onClick={onOpenNetwork}
              data-voice-action="red"
              className="nx-network-btn"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z" />
                <circle cx="12" cy="10" r="2.5" />
              </svg>
              <span>{t.quickStationsBtn}</span>
            </button>
          </div>
        </div>

        <div className="nx-panel nx-section nx-transport-section" data-tut="transport" data-voice-action="transporte">
          <div className="nx-section-head">
            <div>
              <span className="nx-eyebrow">{lang === 'en' ? 'Mobility' : 'Transporte'}</span>
              <h2 className="nx-section-title">{t.busLabel}</h2>
            </div>
          </div>

          <TransportLogos onShow={onShowTransport} />

          <p className="nx-transport-note">
            {lang === 'en' ? 'Tap a logo to see routes and stations.' : 'Toca un logo para ver rutas y estaciones.'}
          </p>
        </div>
      </div>

      <div className="nx-panel nx-events-panel" data-tut="events" data-voice-action="eventos">
        <EventsCarousel lang={lang} onOpenEvent={onOpenEvent} />
      </div>
    </section>
  );
}
