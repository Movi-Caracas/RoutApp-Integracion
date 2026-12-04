/**
 * Servidor de producción de RoutApp Web (Railway).
 * Sirve el build estático Vite (apps/routapp/dist) con fallback SPA y hace proxy
 * same-origin de /api/* y /ad-videos/* hacia routapp-gateway para que las cookies
 * HttpOnly (routapp_session) funcionen sin bloqueos SameSite cross-site.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const INDEX_HTML = path.join(DIST_DIR, 'index.html');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const GATEWAY_URL = String(
  process.env.GATEWAY_URL || 'https://routapp-gateway-production.up.railway.app'
).replace(/\/+$/, '');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8'
};

function buildSecurityHeaders(req, { isHtml = false } = {}) {
  const isHttps = req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket?.encrypted);
  const headers = {
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin'
  };
  if (isHttps) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  }
  if (isHtml) {
    headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' blob: data:; connect-src 'self' https://api.open-meteo.com https://*.basemaps.cartocdn.com https://*.tile.openstreetmap.org https://nominatim.openstreetmap.org https://router.project-osrm.org; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
  }
  return headers;
}

function sendNotFound(req, res) {
  res.writeHead(404, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    ...buildSecurityHeaders(req)
  });
  res.end('Not Found');
}

function isBlockedSensitivePath(pathname) {
  if (pathname.split('/').some((seg) => seg.startsWith('.'))) {
    return true;
  }
  if (/\.(map|bak|sql|log|env)$/i.test(pathname)) {
    return true;
  }
  return false;
}

function isAllowedSpaRoute(pathname) {
  return (
    pathname === '/' ||
    pathname === '/login' ||
    pathname === '/parada' ||
    pathname.startsWith('/parada/') ||
    pathname === '/sistema' ||
    pathname.startsWith('/sistema/')
  );
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function proxyToGateway(req, res) {
  const targetUrl = `${GATEWAY_URL}${req.url}`;
  try {
    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined) continue;
      const lower = k.toLowerCase();
      if (lower === 'host' || lower === 'connection' || lower === 'content-length') continue;
      headers[k] = Array.isArray(v) ? v.join(', ') : v;
    }
    headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] || 'https';

    const hasBody = !['GET', 'HEAD'].includes(req.method || 'GET');
    const body = hasBody ? await readBody(req) : undefined;

    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: hasBody && body.length ? body : undefined,
      redirect: 'manual'
    });

    const outHeaders = {
      ...buildSecurityHeaders(req)
    };
    upstream.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (lower === 'transfer-encoding' || lower === 'content-encoding' || lower === 'content-length') {
        return;
      }
      if (lower === 'set-cookie') return;
      outHeaders[key] = value;
    });

    const setCookies =
      typeof upstream.headers.getSetCookie === 'function'
        ? upstream.headers.getSetCookie()
        : upstream.headers.get('set-cookie')
          ? [upstream.headers.get('set-cookie')]
          : [];
    if (setCookies.length) {
      outHeaders['set-cookie'] = setCookies;
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    outHeaders['content-length'] = String(buf.length);
    res.writeHead(upstream.status, outHeaders);
    res.end(buf);
  } catch (err) {
    res.writeHead(502, {
      'Content-Type': 'application/json; charset=utf-8',
      ...buildSecurityHeaders(req)
    });
    res.end(JSON.stringify({ error: 'Gateway upstream unreachable', detail: err?.message || 'proxy_error' }));
  }
}

function serveStaticFile(filePath, req, res) {
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const stat = fs.statSync(filePath);
  const cacheControl = filePath.includes(`${path.sep}assets${path.sep}`)
    ? 'public, max-age=31536000, immutable'
    : 'public, max-age=300';
  const securityHeaders = buildSecurityHeaders(req, { isHtml: ext === '.html' });

  if (ext === '.mp4' && req.headers.range) {
    const match = /bytes=(\d+)-(\d*)/.exec(req.headers.range);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      res.writeHead(206, {
        'Content-Type': mime,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(end - start + 1),
        'Cache-Control': cacheControl,
        ...securityHeaders
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
  }

  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': String(stat.size),
    'Accept-Ranges': 'bytes',
    'Cache-Control': ext === '.html' ? 'no-cache' : cacheControl,
    ...securityHeaders
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const rawUrl = req.url || '/';
  let pathname;
  try {
    pathname = decodeURIComponent(rawUrl.split('?')[0]);
  } catch {
    res.writeHead(400, {
      'Content-Type': 'text/plain; charset=utf-8',
      ...buildSecurityHeaders(req)
    });
    res.end('Bad Request');
    return;
  }

  if (isBlockedSensitivePath(pathname)) {
    sendNotFound(req, res);
    return;
  }

  if (pathname === '/healthz') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      ...buildSecurityHeaders(req)
    });
    res.end(JSON.stringify({ ok: true, service: 'routapp-web', gateway: GATEWAY_URL }));
    return;
  }

  if (pathname === '/api' || pathname.startsWith('/api/')) {
    proxyToGateway(req, res);
    return;
  }

  // Servir /ad-videos directamente desde public/parada/ad-videos si existe en dist, sino proxy
  if (pathname.startsWith('/ad-videos/')) {
    const localVideo = path.join(DIST_DIR, 'parada', 'ad-videos', path.basename(pathname));
    if (fs.existsSync(localVideo) && fs.statSync(localVideo).isFile()) {
      serveStaticFile(localVideo, req, res);
      return;
    }
    proxyToGateway(req, res);
    return;
  }

  const normalized = path.normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, '');
  const candidate = path.join(DIST_DIR, normalized);
  if (candidate.startsWith(DIST_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    serveStaticFile(candidate, req, res);
    return;
  }

  if (pathname.startsWith('/assets/') || path.extname(pathname) !== '') {
    sendNotFound(req, res);
    return;
  }

  // SPA fallback sólo para rutas permitidas
  if (isAllowedSpaRoute(pathname)) {
    if (fs.existsSync(INDEX_HTML)) {
      serveStaticFile(INDEX_HTML, req, res);
      return;
    }
  } else {
    sendNotFound(req, res);
    return;
  }

  res.writeHead(503, {
    'Content-Type': 'text/plain; charset=utf-8',
    ...buildSecurityHeaders(req)
  });
  res.end('RoutApp dist not built yet.');
});

server.listen(PORT, HOST, () => {
  console.log(`[routapp-web] Sirviendo dist en http://${HOST}:${PORT} -> Gateway ${GATEWAY_URL}`);
});
