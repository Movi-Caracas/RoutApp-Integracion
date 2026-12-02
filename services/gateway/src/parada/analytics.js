/**
 * Analítica local en JSONL para RoutApp Parada.
 */
import fs from 'node:fs';
import path from 'node:path';

export class ParadaAnalytics {
  constructor(filePath) {
    this.filePath = filePath;
  }

  record(event) {
    const clean = {
      ts: new Date().toISOString(),
      tipo: String(event?.tipo || event?.type || 'evento').slice(0, 64),
      seccion: String(event?.seccion || 'parada').slice(0, 64),
      etiqueta: String(event?.etiqueta || event?.label || '').slice(0, 120),
      meta: event?.meta && typeof event.meta === 'object' ? event.meta : undefined
    };
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.appendFileSync(this.filePath, `${JSON.stringify(clean)}\n`, 'utf8');
    } catch {
      // No romper flujo si no se puede escribir disco
    }
    return clean;
  }

  summary() {
    const countsByType = {};
    let total = 0;
    let lastEvents = [];
    if (fs.existsSync(this.filePath)) {
      try {
        const lines = fs.readFileSync(this.filePath, 'utf8').split('\n').filter(Boolean);
        total = lines.length;
        for (const line of lines.slice(-500)) {
          try {
            const obj = JSON.parse(line);
            const k = obj.tipo || obj.type || 'evento';
            countsByType[k] = (countsByType[k] || 0) + 1;
          } catch {
            // ignorar línea malformada
          }
        }
        lastEvents = lines
          .slice(-10)
          .map((l) => {
            try {
              return JSON.parse(l);
            } catch {
              return null;
            }
          })
          .filter(Boolean);
      } catch {
        // sin eventos
      }
    }
    return { total, por_tipo: countsByType, recientes: lastEvents };
  }
}
