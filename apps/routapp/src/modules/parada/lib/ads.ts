import type { Advertisement } from '../data/ads';
import { ADVERTISEMENTS } from '../data/ads';

function mergeVideoAds(vids: Advertisement[]): Advertisement[] {
  const base = [...ADVERTISEMENTS];
  return vids.map((v, i) => {
    const local = base[i] || base.find((b) => b.video && v.video && b.video.replace(/^\//,'').endsWith(v.video.replace(/^.*\//,''))) || base[0];
    return {
      ...local,
      ...v,
      id: v.id || local?.id || `adv-${i + 1}`,
      url: v.url || local?.url || 'https://www.caracas.gob.ve/',
      cta: (v.cta && (v.cta.es || v.cta.en)) ? v.cta : (local?.cta || { es: 'Más información', en: 'More info' }),
      title: (v.title && (v.title.es || v.title.en)) ? v.title : (local?.title || { es: 'Anuncio', en: 'Ad' }),
      body: (v.body && (v.body.es || v.body.en)) ? v.body : (local?.body || { es: '', en: '' }),
      place: (v.place && (v.place.es || v.place.en)) ? v.place : (local?.place || { es: '', en: '' }),
      tag: (v.tag && (v.tag.es || v.tag.en)) ? v.tag : (local?.tag || { es: 'ANUNCIO', en: 'AD' }),
      destId: v.destId || local?.destId,
      kind: v.kind || local?.kind || 'totem',
      accent: v.accent || local?.accent || '#0073FF',
    } as Advertisement;
  });
}

export async function fetchAds(): Promise<Advertisement[]> {
  try {
    const v = await fetch('/api/ad-videos', { credentials: 'include', headers: { Accept: 'application/json' } });
    if (v.ok) {
      const vids = (await v.json()) as Advertisement[];
      if (Array.isArray(vids) && vids.length) return mergeVideoAds(vids);
    }
  } catch {
    /* fallback */
  }
  try {
    const r = await fetch('/api/anuncios', { credentials: 'include', headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('no ads');
    const data = (await r.json()) as Advertisement[];
    if (Array.isArray(data) && data.length) return mergeVideoAds(data);
  } catch {
    /* fallback local */
  }
  return [...ADVERTISEMENTS];
}
