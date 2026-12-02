export const PARADA_BASE = '/parada/';

export function paradaAsset(path: string): string {
  const clean = String(path || '').trim();
  if (!clean) return PARADA_BASE;
  if (/^(https?:\/\/|data:|blob:)/i.test(clean)) return clean;
  if (clean.startsWith('/parada/') || clean.startsWith('/brand/') || clean.startsWith('/ad-videos/')) {
    return clean;
  }
  return `${PARADA_BASE}${clean.replace(/^\/+/, '')}`;
}
