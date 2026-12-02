import { useEffect, useState } from 'react';
import useEmblaCarousel from '@animate-ui/react/primitives/carousel';
import type { Lang } from '../data/types';
import { EVENTS_DATA, POSTER } from '../data/events';
import { getI18n, pick } from '../data/i18n';

interface EventsCarouselProps {
  lang: Lang;
  onOpenEvent: (eventId: string) => void;
}

export function EventsCarousel({ lang, onOpenEvent }: EventsCarouselProps) {
  const [paused, setPaused] = useState(false);
  const t = getI18n(lang);
  const [emblaRef, emblaApi] = useEmblaCarousel({
    loop: true,
    align: 'start'
  });

  const move = (nextDir: number) => {
    if (nextDir > 0) emblaApi?.scrollNext();
    else emblaApi?.scrollPrev();
  };

  useEffect(() => {
    if (paused || !emblaApi) return;
    const timer = window.setInterval(() => emblaApi.scrollNext(), 6500);
    return () => window.clearInterval(timer);
  }, [emblaApi, paused]);

  return (
    <div className="nx-events-card" data-slot="carousel">
      <div className="nx-section-head nx-events-head">
        <div>
          <span className="nx-eyebrow">Agenda</span>
          <h2 className="nx-section-title">{t.eventsTitle}</h2>
        </div>
        <div className="nx-events-tools">
          <button
            type="button"
            data-slot="carousel-previous"
            onClick={() => move(-1)}
            aria-label="Evento anterior"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <button
            type="button"
            data-slot="carousel-next"
            onClick={() => move(1)}
            aria-label="Siguiente evento"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
      </div>

      <div
        className="nx-events-viewport"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={() => setPaused(false)}
      >
        <div ref={emblaRef} className="nx-events-embla" data-slot="carousel-viewport">
          <div className="nx-events-track">
            {EVENTS_DATA.map((ev) => {
              const poster = (POSTER as any)[ev.id] || { bg: 'linear-gradient(180deg,#0f172a,#1e293b)', art: '' };
              const img = (ev as any).image ? `${import.meta.env.BASE_URL}${String((ev as any).image).replace(/^\//, '')}` : '';
              return (
                <div key={ev.id} className="nx-event-slide">
                  <button
                    type="button"
                    className="nx-event-card event-card"
                    onClick={() => onOpenEvent(ev.id)}
                  >
                    <div className="nx-event-media" style={img ? undefined : { background: poster.bg }}>
                      {img ? (
                        <img src={img} alt="" loading="lazy" />
                      ) : (
                        <svg viewBox="0 0 120 112" preserveAspectRatio="xMidYMid slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: poster.art }} />
                      )}
                      <span className="nx-event-badge">CARACAS</span>
                    </div>
                    <div className="nx-event-body">
                      <h3 className="nx-event-title">{pick(ev.title, lang)}</h3>
                      <p className="nx-event-place">{pick(ev.venue, lang)}</p>
                      <p className="nx-event-date">
                        <i style={{ background: ev.accent }} aria-hidden="true" />
                        {pick(ev.date, lang)}
                      </p>
                      <p className="nx-event-sub">{pick(ev.subtitle, lang)}</p>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
