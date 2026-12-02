export interface AreaPoint {
  id: string; nombre: string; lat: number; lng: number;
  visitas: number; sesiones?: number; usuarios?: number; rutas?: number; share?: number;
}

interface Props { destinos: AreaPoint[]; titulo?: string }

const C = 28; // tamaño del cuadrado (área)

/** Análisis por área con **cuadrados**: cada cuadrado = área; cada **esquina** = un dato; sombreado = **cobertura** (sesiones/visitas). */
export function AreaGrid({ destinos, titulo = 'Cobertura de área · sesiones por lugar' }: Props) {
  const W = 560, H = 340, pad = 40;
  if (!destinos.length) return <p className="muted">Sin datos todavía.</p>;

  const lats = destinos.map((d) => d.lat), lngs = destinos.map((d) => d.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const spanLat = (maxLat - minLat) || 0.01, spanLng = (maxLng - minLng) || 0.01;
  const proj = (d: AreaPoint) => ({ x: pad + (d.lng - minLng) / spanLng * (W - 2 * pad), y: pad + (maxLat - d.lat) / spanLat * (H - 2 * pad) });

  // valor por punto = sesiones por lugar (o visitas)
  const valorDe = (d: AreaPoint) => d.sesiones ?? d.visitas ?? 0;

  const cols = Math.ceil((W - 2 * pad) / C);
  const rows = Math.ceil((H - 2 * pad) / C);

  // binning en cuadrados; valor por celda = suma de sesiones/visitas
  const cellVal = new Map<string, number>();
  const cellNames = new Map<string, string[]>();
  for (const d of destinos) {
    const { x, y } = proj(d);
    const col = Math.floor((x - pad) / C);
    const row = Math.floor((y - pad) / C);
    const key = `${col},${row}`;
    cellVal.set(key, (cellVal.get(key) || 0) + valorDe(d));
    cellNames.set(key, [...(cellNames.get(key) || []), d.nombre]);
  }

  // vértices: cada esquina representa un dato (suma de celdas adyacentes)
  const vertices = new Map<string, { x: number; y: number; v: number; names: string[] }>();
  const addVertex = (col: number, row: number, v: number, name?: string) => {
    const key = `${col},${row}`;
    const cur = vertices.get(key) ?? { x: pad + col * C, y: pad + row * C, v: 0, names: [] };
    cur.v += v; if (name) cur.names.push(name);
    vertices.set(key, cur);
  };
  for (const d of destinos) {
    const { x, y } = proj(d);
    const col = Math.floor((x - pad) / C), row = Math.floor((y - pad) / C);
    const v = valorDe(d);
    // la esquina más cercana dentro de la celda + contribución a las 4 esquinas
    addVertex(col, row, v, d.nombre);
    addVertex(col + 1, row, v, d.nombre);
    addVertex(col, row + 1, v, d.nombre);
    addVertex(col + 1, row + 1, v, d.nombre);
  }

  const maxCell = Math.max(1, ...[...cellVal.values()]);
  const totalCells = cols * rows;
  const covered = [...cellVal.keys()].filter((k) => (cellVal.get(k) || 0) > 0).length;
  const cobertura = totalCells ? covered / totalCells : 0;

  // grid de fondo (cuadrados) + celdas cubiertas + esquinas + puntos de lugar
  const cellsSvg: string[] = [];
  for (let col = 0; col < cols; col++) {
    for (let row = 0; row < rows; row++) {
      const x = pad + col * C, y = pad + row * C;
      const v = cellVal.get(`${col},${row}`) || 0;
      const intensity = v > 0 ? 0.15 + 0.55 * (v / maxCell) : 0;
      const names = (cellNames.get(`${col},${row}`) || []).join(', ');
      cellsSvg.push(`<rect x="${x}" y="${y}" width="${C}" height="${C}" fill="${v > 0 ? `rgba(0,115,255,${intensity.toFixed(3)})` : 'none'}" stroke="rgba(148,163,184,0.10)" stroke-width="1">${names ? `<title>${names}: ${v}</title>` : ''}</rect>`);
    }
  }
  const vertsSvg = [...vertices.values()].map((v) => `<rect x="${v.x - 1.6}" y="${v.y - 1.6}" width="3.2" height="3.2" fill="#fbbf24"><title>${v.names.join(', ')}: ${Math.round(v.v)}</title></rect>`).join('');
  const ptsSvg = destinos.map((d) => {
    const { x, y } = proj(d); const v = valorDe(d);
    return `<g><rect x="${x - 2.5}" y="${y - 2.5}" width="5" height="5" fill="#02060d" stroke="#0073FF" stroke-width="1.2"/><text x="${x}" y="${y - 5}" text-anchor="middle" font-size="10" fill="#e2e8f0">${d.nombre}${v ? ` (${v})` : ''}</text></g>`;
  }).join('');

  return (
    <div className="area-analysis">
      <h2>{titulo}</h2>
      <div className="card">
        <svg className="mapa area" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cuadrados por área; cada esquina un dato; sombreado por cobertura">
          <g dangerouslySetInnerHTML={{ __html: cellsSvg.join('') }} />
          <g dangerouslySetInnerHTML={{ __html: vertsSvg }} />
          <g dangerouslySetInnerHTML={{ __html: ptsSvg }} />
        </svg>
        <div className="hex-legend muted">
          <span>Cuadrado = área · esquina ámbar = dato · sombreado = cobertura</span>
          <span>Sesiones por lugar · punto = lugar (n)</span>
          <span>Cobertura: {Math.round(cobertura * 100)}%</span>
        </div>
      </div>
    </div>
  );
}
