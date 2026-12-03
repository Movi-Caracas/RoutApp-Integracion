import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fsNode from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GATEWAY_ROOT = path.resolve(__dirname, '..', '..');
const REPO_ROOT = path.resolve(GATEWAY_ROOT, '..', '..');

function resolveFirstExisting(candidates) {
  const valid = candidates.filter(Boolean);
  for (const c of valid) {
    if (fsNode.existsSync(c)) return c;
  }
  return valid[0] || null;
}

export function resolveTtsCacheDir(customDir) {
  const dir = resolveFirstExisting([
    customDir,
    path.join(GATEWAY_ROOT, 'data', 'tts-cache'),
    path.join(REPO_ROOT, 'fuentes', 'pi-innova', 'data', 'tts-cache')
  ]);
  if (dir && !fsNode.existsSync(dir)) {
    try {
      fsNode.mkdirSync(dir, { recursive: true });
    } catch {}
  }
  return dir;
}

const LANG_MAP = {
  es: 'es',
  en: 'en',
  pt: 'pt',
  zh: 'zh',
  ru: 'ru',
  fa: 'fa',
  tr: 'tr',
  spanish: 'es',
  english: 'en',
  portuguese: 'pt',
  chinese: 'zh',
  russian: 'ru',
  farsi: 'fa',
  turkish: 'tr'
};

export function mapTtsLang(lang) {
  const norm = String(lang || 'es').trim().toLowerCase();
  return LANG_MAP[norm] || 'es';
}

export function sanitizeTtsText(text) {
  const raw = String(text || '').trim();
  if (!raw) return 'Hola, bienvenido a RoutApp.';
  const limited = raw.length > 500 ? raw.slice(0, 500) : raw;
  return limited;
}

async function fetchAssemblyAiTts(apiKey, voiceId, text, signal) {
  const apiRes = await fetch('https://tts.us.assemblyai.com/v1/speech', {
    method: 'POST',
    headers: {
      'Authorization': apiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      text,
      voice_id: voiceId,
      container: 'wav',
      stream: false
    }),
    signal
  });
  if (!apiRes.ok) return null;
  const arrayBuffer = await apiRes.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function handleParadaTts(req, res) {
  const apiKey = String(process.env.ASSEMBLYAI_API_KEY || '').trim();
  if (!apiKey) return res.status(503).json({ error: 'tts no disponible' });

  const text = sanitizeTtsText(req.method === 'POST' ? (req.body?.text || req.body?.texto) : (req.query?.text || req.query?.texto));
  const lang = mapTtsLang(req.method === 'POST' ? req.body?.lang : req.query?.lang);

  const cacheDir = resolveTtsCacheDir();
  const cacheFile = cacheDir ? path.join(cacheDir, `${crypto.createHash('sha256').update(`${text}:${lang}`).digest('hex')}.wav`) : null;

  if (cacheFile && fsNode.existsSync(cacheFile)) {
    res.setHeader('Content-Type', 'audio/wav');
    return res.sendFile(cacheFile);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    const buffer = await fetchAssemblyAiTts(apiKey, String(process.env.TOTEM_ASSEMBLYAI_VOICE || 'aai-dalia').trim(), text, controller.signal);
    if (!buffer) return res.status(503).json({ error: 'tts no disponible' });

    if (cacheFile) {
      try { fsNode.writeFileSync(cacheFile, buffer); } catch {}
    }

    res.setHeader('Content-Type', 'audio/wav');
    return res.send(buffer);
  } catch {
    return res.status(503).json({ error: 'tts no disponible' });
  } finally {
    clearTimeout(timer);
  }
}
