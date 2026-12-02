import type { Lang } from '../data/types';
import { EVENTS_DATA, POSTER } from '../data/events';
import { pick } from '../data/i18n';

type EventItem = (typeof EVENTS_DATA)[number];

/** Imagen local (data URL SVG) para la tarjeta y la ventana ampliada. Sin remoto. */
export function eventPosterDataUrl(ev: EventItem, lang: Lang): string {
  const poster = POSTER[ev.id as keyof typeof POSTER];
  const bg = ((poster?.bg || '').match(/#[0-9a-fA-F]{3,8}/g) || ['#0b1330'])[0] || '#0b1330';
  const art = poster?.art || '';
  const title = pick(ev.title, lang);
  const safeTitle = title.replace(/[&<>"]/g, '');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 112" width="480" height="448">` +
    `<rect width="120" height="112" fill="${bg}"/>` +
    art +
    `<rect x="0" y="86" width="120" height="26" fill="rgba(2,6,13,0.55)"/>` +
    `<text x="60" y="101" text-anchor="middle" font-size="8" font-weight="800" fill="#ffffff">${safeTitle}</text>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
