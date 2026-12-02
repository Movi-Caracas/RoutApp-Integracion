# Supabase (PostGIS, Auth y Storage)

## Pasos de configuración
1. Crea un proyecto en [Supabase](https://supabase.com).
2. En **Database > Extensions**, verifica que `postgis` esté habilitada (también se activa en la migración).
3. Ejecuta [`migrations/001_init_postgis.sql`](./migrations/001_init_postgis.sql) en el **SQL Editor**.
4. Configura en Railway las variables `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`.
