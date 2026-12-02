/**
 * Ruta Express para Asistente IA FAQ (/api/ai/assist).
 * Migrado de movi-unc-piloto/functions/api/ai/assist.js.
 */
import express from 'express';
import { answerFaq, createOpenRouterClient, parseFaqQuestion } from '../lib/aiFaq.js';

export function createAiRouter({ aiClient = null } = {}) {
  const router = express.Router();

  router.post('/assist', async (req, res) => {
    const question = parseFaqQuestion(req.body);
    if (!question) {
      return res.status(400).json({ error: 'Escribe una pregunta válida de hasta 500 caracteres.' });
    }
    const client = aiClient || createOpenRouterClient(process.env.OPENROUTER_API_KEY);
    const result = await answerFaq(question, client);
    return res.status(200).json(result);
  });

  return router;
}
