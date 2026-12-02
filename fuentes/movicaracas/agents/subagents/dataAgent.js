/**
 * Subagente 2: DataAgent — Operaciones CRUD de alto volumen en Supabase y caché Redis.
 */
import { cacheGet, cacheSet } from '../../backend/src/lib/redis.js';
import { supabaseRequest } from '../../backend/src/lib/supabase.js';

export const DataAgent = {
  async read_supabase_table({ table, query_params = 'select=*&limit=50' }) {
    if (!table) throw new Error('Se requiere el nombre de la tabla.');
    return supabaseRequest(`/rest/v1/${encodeURIComponent(table)}?${query_params}`);
  },

  async write_batch_records({ table, records_array }) {
    if (!table || !Array.isArray(records_array) || !records_array.length) {
      throw new Error('Se requiere table y records_array no vacío.');
    }
    return supabaseRequest(`/rest/v1/${encodeURIComponent(table)}`, {
      method: 'POST',
      body: records_array
    });
  },

  async cache_get_or_set({ key, ttl = 60, data }) {
    if (!key) throw new Error('Se requiere key para caché.');
    const existing = await cacheGet(key);
    if (existing !== null) return { hit: true, data: existing };
    if (data !== undefined) {
      await cacheSet(key, data, ttl);
    }
    return { hit: false, data: data ?? null };
  }
};
