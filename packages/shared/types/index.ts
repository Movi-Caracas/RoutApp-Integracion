/**
 * Shared RutApp domain types.
 * Keep these interfaces transport-agnostic and reusable across Sistema, Totem and Gateway.
 */

export type Surface = 'sistema' | 'totem';
export type ChatSource = 'intent-local' | 'ollama-local' | 'ollama-cloud';
export type OccupancyLevel = 'low' | 'medium' | 'high' | 'critical';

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
  mode?: 'bus' | 'metro' | 'metrobus' | 'walk' | 'mixed';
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
  updatedAt: string; // ISO 8601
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
  confidence?: number; // 0..1
  observedAt: string; // ISO 8601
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
  startsAt?: string; // ISO 8601
  endsAt?: string; // ISO 8601
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  timestamp?: string; // ISO 8601
}

export interface ChatRequest {
  messages: ChatMessage[];
  surface: Surface;
  locale?: string;
  sessionId?: string;
  context?: Record<string, unknown>;
}

export interface ChatResponse {
  message: ChatMessage;
  source: ChatSource;
  model?: string;
  confidence?: number; // 0..1
  suggestions?: string[];
  metadata?: Record<string, unknown>;
}

export interface ApiError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}
