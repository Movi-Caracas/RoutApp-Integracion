import type { RoutePoint } from '../data/types';

export const MAP_WIDTH = 480;
export const MAP_HEIGHT = 310;

import { geojsonToLatLngLines } from '../../../shared/geo';
export const MAP_BOUNDS = {
  latMin: 10.435,
  latMax: 10.525,
  lngMin: -66.975,
  lngMax: -66.795
};

export interface ProjectedPoint {
  x: number;
  y: number;
}

export interface MapBounds { latMin:number; latMax:number; lngMin:number; lngMax:number; }

export function project(point: RoutePoint, b: MapBounds = MAP_BOUNDS): ProjectedPoint {
  const ancho = b.lngMax - b.lngMin;
  const alto = b.latMax - b.latMin;
  return {
    x: Math.round((((point.lng - b.lngMin) / ancho) * MAP_WIDTH) * 10) / 10,
    y: Math.round((((b.latMax - point.lat) / alto) * MAP_HEIGHT) * 10) / 10
  };
}

export function pointsToPath(points: readonly RoutePoint[]): string {
  if (points.length < 2) {
    return '';
  }
  return points
    .map((point, index) => {
      const projected = project(point);
      return `${index === 0 ? 'M' : 'L'} ${projected.x},${projected.y}`;
    })
    .join(' ');
}

export function geojsonLinesToSvgPaths(geojson: any, b: MapBounds = MAP_BOUNDS): string[] {
  const lines = geojsonToLatLngLines(geojson);
  return lines.map((line: Array<[number, number]>) => {
    const pts: RoutePoint[] = line.map(([lat, lng]: [number, number]) => ({ lat, lng }));
    return pointsToPath(pts);
  }).filter((p: string) => p.length > 0);
}

interface SchematicPoint {
  x: number;
  y: number;
}

// Alinea la geometria real (proyectada) con los puntos esquematicos del HTML.
// Mantiene la forma real de la ruta y hace coincidir origen/destino visuales.
export function alignRouteToSchematic(
  points: readonly RoutePoint[],
  originReal: RoutePoint,
  destReal: RoutePoint,
  originSchematic: SchematicPoint,
  destSchematic: SchematicPoint
): string {
  if (points.length < 2) {
    return '';
  }
  const origen = project(originReal);
  const destino = project(destReal);
  const dx = destino.x - origen.x;
  const dy = destino.y - origen.y;
  const distanciaReal = Math.hypot(dx, dy);
  const sdx = destSchematic.x - originSchematic.x;
  const sdy = destSchematic.y - originSchematic.y;
  const distanciaEsquematica = Math.hypot(sdx, sdy);

  if (distanciaReal < 0.5 || distanciaEsquematica < 0.5) {
    return pointsToPath(points);
  }

  const escala = distanciaEsquematica / distanciaReal;
  const angulo = Math.atan2(sdy, sdx) - Math.atan2(dy, dx);
  const cos = Math.cos(angulo);
  const sin = Math.sin(angulo);

  return points
    .map((point, index) => {
      const p = project(point);
      const vx = (p.x - origen.x) * escala;
      const vy = (p.y - origen.y) * escala;
      const x = Math.round((originSchematic.x + vx * cos - vy * sin) * 10) / 10;
      const y = Math.round((originSchematic.y + vx * sin + vy * cos) * 10) / 10;
      return `${index === 0 ? 'M' : 'L'} ${x},${y}`;
    })
    .join(' ');
}
