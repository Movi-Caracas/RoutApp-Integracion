/**
 * Subagente 5: DevAgent — Asistente DevOps para migraciones SQL PostGIS y health tests.
 */

export const DevAgent = {
  async generate_sql_migration({ schema_changes = [] }) {
    const statements = schema_changes.map((c) => {
      if (c.action === 'add_column') {
        return `ALTER TABLE public.${c.table} ADD COLUMN IF NOT EXISTS ${c.column} ${c.type};`;
      }
      return `-- Cambio no reconocido: ${JSON.stringify(c)}`;
    });
    return { sql: statements.join('\n') };
  },

  async run_api_health_tests({ endpoint_list = [] }) {
    const results = [];
    for (const url of endpoint_list) {
      const start = Date.now();
      try {
        const res = await fetch(url);
        results.push({ url, ok: res.ok, status: res.status, ms: Date.now() - start });
      } catch (err) {
        results.push({ url, ok: false, error: err.message, ms: Date.now() - start });
      }
    }
    return { tested: results.length, results };
  }
};
