/**
 * Tipos compartidos de RoutApp (Parada Inteligente + Sistema + Gateway).
 * Alineados con docs/integracion/01_CONTRATO_CONGELADO.md.
 */

export type Surface = 'sistema' | 'parada';
export type UserRole = 'pasajero' | 'conductor' | 'admin' | 'parada' | 'estudiante' | 'docente';
export type RedirectTarget = '/parada' | '/sistema' | '/login';
export type ChatSource = 'intent-local' | 'ollama-local' | 'ollama-cloud';
export type OccupancyLevel = 'low' | 'medium' | 'high' | 'critical';

export interface UserPublic {
  id: string;
  cedula: string;
  correo: string;
  nombres: string;
  apellidos: string;
  rol: UserRole;
  es_parada: boolean;
  kiosk_id: string | null;
  kiosk_code?: string | null;
  activo: boolean;
}

export interface AuthResponse {
  ok?: boolean;
  authenticated?: boolean;
  user: UserPublic | null;
  redirect_to: RedirectTarget;
  error?: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface Stop {
  id: string;
  code?: string;
  name: string;
  description?: string;
  location: GeoPoint;
  routes: string[];
  amenities?: string[];
  accessible?: boolean;
  active?: boolean;
}

export interface Route {
  id: string;
  code: string;
  name: string;
  color?: string;
  mode?: 'bus' | 'metro' | 'metrobus' | 'walk' | 'drive' | 'mixed';
  stopIds: string[];
  polyline?: GeoPoint[];
  frequencyMin?: number;
  active?: boolean;
}

export interface Vehicle {
  id: string;
  label?: string;
  routeId?: string;
  tripId?: string;
  location: GeoPoint;
  heading?: number;
  speedKph?: number;
  occupancy?: OccupancyLevel;
  updatedAt: string;
  source?: 'gps' | 'driver-kit' | 'simulated';
}

export interface Occupancy {
  id: string;
  vehicleId?: string;
  routeId?: string;
  stopId?: string;
  level: OccupancyLevel;
  passengers?: number;
  capacity?: number;
  confidence?: number;
  observedAt: string;
  source: 'camera' | 'sensor' | 'manual' | 'estimated';
}

export interface Ad {
  id: string;
  title: string;
  body?: string;
  mediaType: 'image' | 'video' | 'html';
  mediaUrl: string;
  ctaLabel?: string;
  ctaUrl?: string;
  active: boolean;
  priority?: number;
  surfaces?: Surface[];
  startsAt?: string;
  endsAt?: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  timestamp?: string;
}

export interface ChatRequest {
  mensajes?: ChatMessage[];
  messages?: ChatMessage[];
  surface?: Surface;
  modelo?: string;
  locale?: string;
}

export interface ChatResponse {
  respuesta: string;
  modelo: string;
  origen: ChatSource | string;
}

export interface ApiError {
  code?: string;
  error: string;
  details?: Record<string, unknown>;
}
