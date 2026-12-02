import { paradaAsset } from './assets';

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
    if (/^https?:\/\//i.test(own)) return own;
    return paradaAsset(own);
  }
  const name = place.name || '';
  for (const n of NAME_IMAGES) if (n.match.test(name)) return paradaAsset(n.image);
  return paradaAsset(transportFallback(place.kind));
}

export function stopImageOrFallback(place: StopLike, fallback = 'assets/transport/bus.webp'): string {
  try {
    return stopImage(place);
  } catch {
    return paradaAsset(fallback);
  }
}
