/**
 * Cliente Redis con respaldo automático en memoria cuando REDIS_URL no está configurado.
 */
import { createClient } from 'redis';

const memoryCache = new Map();
let client = null;

async function getClient() {
  if (client?.isOpen) return client;
  const url = process.env.REDIS_URL;
  if (!url) return null;

  client = createClient({ url });
  client.on('error', (err) => console.warn('[redis] error:', err.message));
  await client.connect();
  return client;
}

export async function cacheGet(key) {
  try {
    const redis = await getClient();
    if (redis) {
      const raw = await redis.get(key);
      return raw ? JSON.parse(raw) : null;
    }
  } catch (err) {
    console.warn('[redis] fallback get:', err.message);
  }

  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value;
}

export async function cacheSet(key, value, ttlSeconds = 60) {
  try {
    const redis = await getClient();
    if (redis) {
      await redis.setEx(key, ttlSeconds, JSON.stringify(value));
      return true;
    }
  } catch (err) {
    console.warn('[redis] fallback set:', err.message);
  }

  memoryCache.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  return true;
}
