import type { AdKind, Advertisement, AdSite } from '../data/ads';
import { ADVERTISEMENTS } from '../data/ads';
import { CURRENT_TOTEM } from '../data/totems';

export interface NearestAdSiteLeg {
  site_id: string;
  site_name: string;
  address: string;
  lat: number;
  lng: number;
  mode: 'walk' | 'drive';
  is_fallback: boolean;
  fallback_reason?: string;
  duration_min: number;
  distance_m: number;
  source: string;
  calles: string[];
  points: Array<[number, number]>;
}

export interface NearestAdSiteResult {
  ad: { id: string; title: string };
  anchor: { lat: number; lng: number; source?: 'user' | 'totem' };
  selection_rule: string;
  selected: NearestAdSiteLeg;
  candidates: NearestAdSiteLeg[];
}

interface PlaceholderAd {
  id?: unknown;
  title?: unknown;
  subtitle?: unknown;
  body?: unknown;
  tag?: unknown;
  cta?: unknown;
  url?: unknown;
  image?: unknown;
  video?: unknown;
  accent?: unknown;
  kind?: unknown;
  sites?: unknown;
}

function adLocalized(value: unknown): { es: string; en: string } {
  const text = String(value || '').trim();
  return { es: text, en: text };
}

function adKind(value: unknown): AdKind {
  return ['food', 'mall', 'event', 'totem', 'tip'].includes(String(value))
    ? (String(value) as AdKind)
    : 'tip';
}

function mapPlaceholderAds(raw: { ads?: PlaceholderAd[] }): Advertisement[] {
  if (!Array.isArray(raw?.ads)) return [];
  const out: Advertisement[] = [];
  for (const item of raw.ads) {
    const sites: AdSite[] = Array.isArray(item.sites)
      ? (item.sites as Array<Record<string, unknown>>)
          .map((site) => ({
            id: String(site.id || ''),
            name: String(site.name || ''),
            address: String(site.address || ''),
            lat: Number(site.lat),
            lng: Number(site.lng),
          }))
          .filter((site) => site.id && site.name && Number.isFinite(site.lat) && Number.isFinite(site.lng))
      : [];
    const id = String(item.id || '').trim();
    if (!id || !sites.length) continue;
    const title = String(item.title || sites[0].name);
    out.push({
      id,
      kind: adKind(item.kind),
      title: adLocalized(title),
      tag: adLocalized(item.tag || 'Publicidad'),
      body: adLocalized(item.body || ''),
      place: adLocalized(sites[0].address || sites[0].name),
      accent: String(item.accent || '#7c3aed'),
      cta: adLocalized(item.cta || 'Ver sede más cercana'),
      image: item.image ? String(item.image) : undefined,
      video: item.video ? String(item.video) : undefined,
      url: item.url ? String(item.url) : undefined,
      sites,
    });
  }
  return out;
}

async function fetchPlaceholderAds(): Promise<Advertisement[]> {
  try {
    const res = await fetch('/api/placeholder/publicidad', {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    return mapPlaceholderAds((await res.json()) as { ads?: PlaceholderAd[] });
  } catch {
    return [];
  }
}

export async function fetchNearestAdSite(
  adId: string,
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<NearestAdSiteResult> {
  const url = `/api/placeholder/publicidad/${encodeURIComponent(adId)}/ubicacion-cercana?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`;
  const res = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' }, signal });
  const body = (await res.json().catch(() => null)) as (NearestAdSiteResult & { error?: string }) | null;
  if (!res.ok || !body?.selected) {
    throw new Error(body?.error || `No se pudo localizar la sede (HTTP ${res.status}).`);
  }
  return body;
}

/** Prefer current browser location when available; otherwise use the totem. */
export function resolveAdAnchor(timeoutMs = 1800): Promise<{ lat: number; lng: number; source: 'user' | 'totem' }> {
  const totem = { lat: CURRENT_TOTEM.lat, lng: CURRENT_TOTEM.lng, source: 'totem' as const };
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(totem);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: { lat: number; lng: number; source: 'user' | 'totem' }) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(totem), timeoutMs);
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => finish({ lat: position.coords.latitude, lng: position.coords.longitude, source: 'user' }),
        () => finish(totem),
        { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 60000 }
      );
    } catch {
      finish(totem);
    }
  });
}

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
  const placeholder = await fetchPlaceholderAds();
  if (placeholder.length) return placeholder;
  try {
    const v = await fetch('/api/ad-videos', { credentials: 'include', headers: { Accept: 'application/json' } });
    if (v.ok) {
      const raw = (await v.json()) as Advertisement[] | { videos?: Array<{ nombre?: string; url?: string; video?: string }> };
      const list = Array.isArray(raw)
        ? raw
        : (Array.isArray(raw?.videos)
            ? raw.videos.map((item, i) => ({ id: `ad-vid-${i + 1}`, video: item.url || item.video } as Advertisement))
            : []);
      if (list.length) return mergeVideoAds(list);
    }
  } catch {
    /* fallback */
  }
  try {
    const r = await fetch('/api/anuncios', { credentials: 'include', headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('no ads');
    const raw = (await r.json()) as Advertisement[] | { anuncios?: Advertisement[] };
    const data = Array.isArray(raw) ? raw : (Array.isArray(raw?.anuncios) ? raw.anuncios : []);
    if (data.length) return mergeVideoAds(data);
  } catch {
    /* fallback local */
  }
  return [...ADVERTISEMENTS];
}
