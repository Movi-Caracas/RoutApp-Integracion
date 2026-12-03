/**
 * Rutas Express unificadas para Asistente IA Laura (/api/ai/assist y /api/chat).
 * Acepta `surface: 'parada' | 'sistema'` para adaptar el contexto.
 * Combina la lógica de FAQ (MoviCaracas) y chat conversacional (Parada Inteligente).
 */
import express from 'express';
import fs from 'node:fs';
import { handleUnifiedChat, checkOllamaHealth, resolveOllamaServerConfig } from '../parada/chat.js';
import { answerFaq, createOpenRouterClient, parseFaqQuestion } from '../lib/aiFaq.js';
import { loadRoadGraph } from '../parada/routing.js';
import { loadConsolidatedDataset } from '../lib/consolidated-routes.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GATEWAY_ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_DATA_DIR = path.join(GATEWAY_ROOT, 'data');

// Cargar grafo vial y dataset consolidado para el contexto de IA
let cachedGraph = null;
let cachedDataset = null;

function getGraph() {
  if (!cachedGraph) {
    const mapFile = path.join(DEFAULT_DATA_DIR, 'maps', 'caracas.json');
    const loaded = loadRoadGraph(mapFile);
    cachedGraph = loaded ? loaded.graph : null;
  }
  return cachedGraph;
}

function getDataset() {
  if (!cachedDataset) {
    cachedDataset = loadConsolidatedDataset(DEFAULT_DATA_DIR);
  }
  return cachedDataset;
}

function readDolar() {
  const dolarFile = path.join(DEFAULT_DATA_DIR, 'dolar', 'dolares.json');
  try {
    if (fs.existsSync(dolarFile)) {
      return JSON.parse(fs.readFileSync(dolarFile, 'utf8'));
    }
  } catch {
    // ignore
  }
  return null;
}

function collectConsolidatedStops(dataset, destinos, seen) {
  for (const r of dataset.routes) {
    for (const s of r.stops || []) {
      const key = `${s.nombre.toLowerCase()}@${s.lat.toFixed(3)},${s.lng.toFixed(3)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const id = s.nombre.toLowerCase().replace(/\s+/g, '_').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (!destinos[id]) {
        destinos[id] = { id, nombre: s.nombre, lat: s.lat, lng: s.lng };
      }
    }
  }
}

function getFixedDestinations() {
  return {
    chacao: { id: 'chacao', nombre: 'Chacao', lat: 10.493031, lng: -66.854536 },
    plaza_venezuela: { id: 'plaza_venezuela', nombre: 'Plaza Venezuela', lat: 10.496234, lng: -66.881876 },
    la_hoyada: { id: 'la_hoyada', nombre: 'La Hoyada', lat: 10.5056, lng: -66.9185 },
    sabana_grande: { id: 'sabana_grande', nombre: 'Sabana Grande', lat: 10.495355, lng: -66.876524 },
    las_mercedes: { id: 'las_mercedes', nombre: 'Las Mercedes', lat: 10.4805, lng: -66.8585 },
    coche: { id: 'coche', nombre: 'Coche', lat: 10.447824, lng: -66.923477 },
    los_simbolos: { id: 'los_simbolos', nombre: 'Los Símbolos', lat: 10.4825, lng: -66.8935 },
    el_valle: { id: 'el_valle', nombre: 'El Valle', lat: 10.468466, lng: -66.904964 },
    ucv: { id: 'ucv', nombre: 'UCV - Ciudad Universitaria', lat: 10.4896, lng: -66.8906 }
  };
}

function handleDestinosGet(_req, res) {
  const dataset = getDataset();
  const destinos = {};
  const seen = new Set();
  collectConsolidatedStops(dataset, destinos, seen);
  Object.assign(destinos, getFixedDestinations());
  res.json({ destinos: Object.values(destinos) });
}

function registerAiRoutes(router, aiClient) {
  router.get('/health', async (_req, res) => {
    const ollama = await checkOllamaHealth();
    res.json({
      ok: true,
      faq: aiClient ? 'configured' : 'fallback',
      ollama: ollama.disponible ? ollama.modo : 'unavailable',
      modelo: ollama.modelo
    });
  });

  router.post('/chat', async (req, res) => {
    try {
      const surface = req.body?.surface === 'sistema' ? 'sistema' : 'parada';
      const graph = getGraph();
      const dataDir = DEFAULT_DATA_DIR;
      const result = await handleUnifiedChat(req.body, { graph, readDolar, dataDir, surface });
      return res.status(result.status).json(result.payload);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.post('/assist', async (req, res) => {
    const question = parseFaqQuestion(req.body);
    if (!question) {
      return res.status(400).json({ error: 'Escribe una pregunta válida de hasta 500 caracteres.' });
    }
    const client = aiClient || createOpenRouterClient(process.env.OPENROUTER_API_KEY);
    const result = await answerFaq(question, client);
    const surface = req.body?.surface === 'sistema' ? 'sistema' : 'parada';
    return res.status(200).json({ ...result, surface });
  });

  router.get('/destinos', handleDestinosGet);
}

export function createAiRouter({ aiClient = null } = {}) {
  const router = express.Router();
  registerAiRoutes(router, aiClient);
  return router;
}
