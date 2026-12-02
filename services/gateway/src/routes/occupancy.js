/**
 * Rutas Express v1 de Aforo Transaccional (/api/v1/*).
 * Migrado de movi-unc-piloto/backend/app/main.py.
 */
import express from 'express';
import { cacheSet } from '../lib/redis.js';
import { createDefaultOccupancyService } from '../services/occupancy.js';

export function createOccupancyRouter(service = createDefaultOccupancyService({ cachePublisher: cacheSet })) {
  const router = express.Router();

  router.post('/viajes/abordar', async (req, res) => {
    try {
      const { trip, snapshot } = await service.abordar(req.body || {});
      return res.status(201).json({ viaje_id: trip.id, estado_viaje: trip.estado_viaje, ocupacion: snapshot });
    } catch (err) {
      if (err.code === 'DUPLICATE_BOARDING') {
        return res.status(409).json({
          error: err.message,
          code: 'DUPLICATE_BOARDING',
          ocupacion: err.ocupacion
        });
      }
      const status = err.status || 404;
      return res.status(status).json({ error: err.message });
    }
  });

  router.post('/viajes/solicitar-parada', async (req, res) => {
    try {
      const { trip, snapshot } = await service.solicitarParada(req.body || {});
      return res.json({ viaje_id: trip.id, estado_viaje: trip.estado_viaje, ocupacion: snapshot });
    } catch (err) {
      const code = err.code === 'CONFLICT' ? 409 : 404;
      return res.status(code).json({ error: err.message });
    }
  });

  router.post('/unidades/:unidadId/telemetria', async (req, res) => {
    try {
      const { confirmedIds, snapshot } = await service.procesarTelemetria(req.params.unidadId, req.body || {});
      return res.json({ descensos_confirmados: confirmedIds, ocupacion: snapshot });
    } catch (err) {
      return res.status(404).json({ error: err.message });
    }
  });

  router.post('/unidades/:unidadId/confirmar-descenso', async (req, res) => {
    try {
      const { count, snapshot } = await service.confirmarDescensoManual(req.params.unidadId, req.body || {});
      return res.json({ confirmados: count, ocupacion: snapshot });
    } catch (err) {
      return res.status(404).json({ error: err.message });
    }
  });

  router.post('/unidades/:unidadId/finalizar-ciclo', async (req, res) => {
    try {
      const { closed, snapshot } = await service.finalizarCiclo(req.params.unidadId);
      return res.json({ viajes_cerrados: closed, ocupacion: snapshot });
    } catch (err) {
      return res.status(404).json({ error: err.message });
    }
  });

  router.get('/unidades/:unidadId/aforo', async (req, res) => {
    try {
      const snap = typeof service.getSnapshotWithFallback === 'function'
        ? await service.getSnapshotWithFallback(req.params.unidadId)
        : service.snapshot(req.params.unidadId);
      return res.json(snap);
    } catch (err) {
      return res.status(404).json({ error: err.message });
    }
  });

  return router;
}
