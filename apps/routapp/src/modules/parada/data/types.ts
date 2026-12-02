export type Lang = 'es' | 'en' | 'zh' | 'ru' | 'fa' | 'tr' | 'pt';

export interface Localized {
  es: string;
  en: string;
  zh?: string;
  ru?: string;
  fa?: string;
  tr?: string;
}

export interface Stop {
  x: number;
  y: number;
  name: Localized;
  type: string;
  url?: string;
  image?: string;
}

export interface Mall {
  x: number;
  y: number;
  name: Localized;
  dist: string;
  url?: string;
  image?: string;
}

export interface Pharmacy {
  x: number;
  y: number;
  name: Localized;
  dist: string;
  address?: string;
  hours?: string;
  url?: string;
}

export interface CommercePlace {
  name: Localized;
  kind: 'mall' | 'market' | 'food' | 'shop' | 'service';
  dist?: string;
  address?: string;
}

export interface Destination {
  id: string;
  coords: { x: number; y: number };
  lat: number;
  lng: number;
  lineColor: string;
  lineBadge: Localized;
  distance: string;
  walkTime: Localized;
  busTime: Localized;
  name: Localized;
  desc: Localized;
  busPath: string;
  walkPath: string;
  stops: readonly Stop[];
  malls: readonly Mall[];
  pharmacies?: readonly Pharmacy[];
  commerce?: readonly CommercePlace[];
}

export interface Totem {
  id: string;
  x: number;
  y: number;
  lat: number;
  lng: number;
  name: Localized;
  sector: Localized;
}

export interface RoutePoint {
  lat: number;
  lng: number;
}

// Lugar cercano devuelto por /api/places y marcado en el mapa por Laura.
export interface NearbyPlace {
  id: string;
  name: string;
  kind: string;
  lat: number;
  lng: number;
  address?: string;
  distance_m?: number;
  url?: string;
  source?: string;
  image?: string;
  maps_url?: string;
  link?: string;
}

export interface RouteAlternative {
  perfil: string;
  distancia_m: number;
  duracion_min: number;
  calles: string[];
  puntos: RoutePoint[];
}

export interface RouteResponse {
  destino: string;
  hasta?: string;
  hasta_nombre?: string;
  desde?: string;
  desde_nombre?: string;
  desde_lat?: number;
  desde_lng?: number;
  modo: 'bus' | 'walk' | 'drive';
  puntos: RoutePoint[];
  distancia_m: number;
  duracion_min: number;
  calles?: string[];
  paradas?: Array<{ id: string; nombre: string; lat: number; lng: number; tipo: string }>;
  alternativas?: RouteAlternative[];
  fuente: string;
}

export type ModalState =
  | { type: 'event'; eventId: string }
  | { type: 'transport'; transport: 'metro' | 'metrobus' | 'bus' }
  | { type: 'network' }
  | { type: 'place'; place: NearbyPlace; autoClose?: boolean }
  | null;
