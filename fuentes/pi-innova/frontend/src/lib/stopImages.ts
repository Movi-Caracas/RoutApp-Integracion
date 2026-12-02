/**
 * Foto local para cada parada/estación sin imagen propia.
 *
 * Orden de preferencia:
 *  1. `image` propia del dato (local, nunca CDN remoto).
 *  2. Mapa por tipo de parada hacia activos locales `assets/transport/*`.
 *  3. Coincidencia por nombre conocido hacia `assets/places/*`.
 *  4. Fallback de transporte según tipo (`kind`) y luego genérico.
 */
const BASE = (import.meta as any).env?.BASE_URL ?? '/';

function asset(p: string): string {
  const base = BASE.endsWith('/') ? BASE : `${BASE}/`;
  return `${base}${p.replace(/^\//, '')}`;
}

export interface StopLike {
  id?: string;
  name?: string;
  kind?: string;
  image?: string;
  sector?: string;
}

const NAME_IMAGES: Array<{ match: RegExp; image: string }> = [
  { match: /chaca(í|i)to/i, image: 'assets/places/chacaito.webp' },
  { match: /altamira/i, image: 'assets/places/plaza-altamira.webp' },
  { match: /plaza\s+venezuela|plaza\s+vzla/i, image: 'assets/places/plaza-venezuela.webp' },
  { match: /bellas\s+artes/i, image: 'assets/places/bellas-artes.webp' },
  { match: /hoyada/i, image: 'assets/places/parque-central.webp' },
  { match: /mercedes/i, image: 'assets/places/c-c-paseo-las-mercedes.webp' },
  { match: /s(í|i)mbolos/i, image: 'assets/places/los-simbolos.webp' },
  { match: /el\s+valle|los\s+pr(ó|o)ceres/i, image: 'assets/places/el-valle.webp' },
  { match: /chacao/i, image: 'assets/places/chacaito.webp' },
  { match: /ucv|san\s+ignacio/i, image: 'assets/places/centro-san-ignacio.webp' },
  { match: /san\s+crist(ó|o)bal|cerro\s+(e|é)l\s+avila/i, image: 'assets/avila.webp' },
];

function transportFallback(kind?: string): string {
  const k = (kind || '').toLowerCase();
  if (k.includes('metrobus') || k.includes('metro_bus')) return 'assets/transport/metrobus.webp';
  if (k.includes('metro') || k.includes('subway') || k.includes('station')) return 'assets/transport/metro.webp';
  if (k.includes('bus') || k.includes('stop') || k.includes('transport')) return 'assets/transport/bus.webp';
  return 'assets/transport/bus.webp';
}

export function stopImage(place: StopLike): string {
  const own = (place.image || '').trim();
  if (own) {
    if (/^https?:\/\//i.test(own)) return own; // dato externo ya verificado; no CDN propio
    return asset(own);
  }
  const name = place.name || '';
  for (const n of NAME_IMAGES) if (n.match.test(name)) return asset(n.image);
  return asset(transportFallback(place.kind));
}

export function stopImageOrFallback(place: StopLike, fallback = 'assets/transport/bus.webp'): string {
  try {
    return stopImage(place);
  } catch {
    return asset(fallback);
  }
}
