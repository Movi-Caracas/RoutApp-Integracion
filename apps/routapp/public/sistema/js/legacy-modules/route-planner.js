/**
 * Módulo F-08: Planificador de rutas, cálculo ETA y parser fonético de destinos (Español de Venezuela).
 * Origen: movi-unc-piloto/src/destination-parser.jsx + movi-unc-piloto/src/route-planner.jsx.
 * Adaptado según docs/INTEGRACION_LEGACY.md.
 */
(function (global) {
  'use strict';

  const URBAN_AVG_SPEED_KMH = 22;

  const CARACAS_DESTINATIONS = [
    { id: 'unc-ivic', nombre: 'Universidad Nacional de las Ciencias (UNC · IVIC)', municipio: 'Altos de Pipe', modo: 'ivic', lat: 10.3992, lng: -66.9745,
      aliases: ['unc', 'universidad nacional de las ciencias', 'la unc', 'ivic', 'altos de pipe', 'campus ivic', 'campus'] },
    { id: 'plaza-venezuela', nombre: 'Plaza Venezuela', municipio: 'Libertador', modo: 'ccs', lat: 10.4966, lng: -66.8851,
      aliases: ['plaza venezuela', 'plaza vzla', 'plaza vnzla', 'zona rental', 'la previsora', 'los caobos'] },
    { id: 'ucv', nombre: 'Ciudad Universitaria (UCV)', municipio: 'Libertador', modo: 'ccs', lat: 10.4896, lng: -66.8913,
      aliases: ['ucv', 'ciudad universitaria', 'universidad central', 'hospital clinico', 'clinico'] },
    { id: 'chacaito', nombre: 'Chacaíto', municipio: 'Chacao', modo: 'ccs', lat: 10.4914, lng: -66.8686,
      aliases: ['chacaito', 'chacayto', 'el rosal', 'bulevar de sabana grande'] },
    { id: 'chacao', nombre: 'Chacao', municipio: 'Chacao', modo: 'ccs', lat: 10.4959, lng: -66.8537,
      aliases: ['chacao', 'municipio chacao', 'plaza bolivar de chacao', 'mercado de chacao'] },
    { id: 'altamira', nombre: 'Altamira', municipio: 'Chacao', modo: 'ccs', lat: 10.4963, lng: -66.8490,
      aliases: ['altamira', 'plaza altamira', 'plaza francia', 'la castellana'] },
    { id: 'sambil-chacao', nombre: 'Centro Sambil Chacao', municipio: 'Chacao', modo: 'ccs', lat: 10.4898, lng: -66.8548,
      aliases: ['sambil', 'sambil chacao', 'centro sambil'] },
    { id: 'ccct', nombre: 'CCCT (Chuao)', municipio: 'Chacao / Baruta', modo: 'ccs', lat: 10.4847, lng: -66.8554,
      aliases: ['ccct', 'centro comercial ciudad tamanaco', 'chuao', 'tamanaco'] },
    { id: 'las-mercedes', nombre: 'Las Mercedes', municipio: 'Baruta', modo: 'ccs', lat: 10.4803, lng: -66.8595,
      aliases: ['las mercedes', 'mercedes', 'tolon', 'paseo las mercedes'] },
    { id: 'petare', nombre: 'Petare', municipio: 'Sucre', modo: 'ccs', lat: 10.4783, lng: -66.8034,
      aliases: ['petare', 'redoma de petare', 'municipio sucre', 'palo verde'] },
    { id: 'la-california', nombre: 'La California / Los Cortijos', municipio: 'Sucre', modo: 'ccs', lat: 10.4816, lng: -66.8195,
      aliases: ['la california', 'california', 'los cortijos', 'cortijos', 'los ruices', 'parque del este', 'parque miranda'] },
    { id: 'baruta', nombre: 'Baruta (Casco Central)', municipio: 'Baruta', modo: 'ccs', lat: 10.4337, lng: -66.8758,
      aliases: ['baruta', 'municipio baruta', 'pueblo de baruta', 'prados del este', 'la trinidad'] },
    { id: 'el-hatillo', nombre: 'El Hatillo', municipio: 'El Hatillo', modo: 'ccs', lat: 10.4242, lng: -66.8260,
      aliases: ['el hatillo', 'hatillo', 'pueblo del hatillo', 'la boyera', 'el cigarral'] },
    { id: 'libertador', nombre: 'Centro / Libertador (Capitolio · La Hoyada)', municipio: 'Libertador', modo: 'ccs', lat: 10.5061, lng: -66.9146,
      aliases: ['libertador', 'municipio libertador', 'capitolio', 'la hoyada', 'el silencio', 'bellas artes', 'parque central'] },
    { id: 'sabana-grande', nombre: 'Sabana Grande', municipio: 'Libertador', modo: 'ccs', lat: 10.4944, lng: -66.8768,
      aliases: ['sabana grande', 'bulevar', 'el recreo', 'chacaíto'] },
    { id: 'el-valle', nombre: 'El Valle / Los Próceres', municipio: 'Libertador', modo: 'ccs', lat: 10.4648, lng: -66.9056,
      aliases: ['el valle', 'valle', 'los proceres', 'proceres', 'coche', 'la rinconada'] },
    { id: 'catia', nombre: 'Catia / Propatria', municipio: 'Libertador', modo: 'ccs', lat: 10.5147, lng: -66.9436,
      aliases: ['catia', 'propatria', 'plaza sucre', 'agua salud', 'perez bonalde'] },
    { id: 'bello-monte', nombre: 'Bello Monte / Santa Mónica', municipio: 'Baruta', modo: 'ccs', lat: 10.4872, lng: -66.8769,
      aliases: ['bello monte', 'colinas de bello monte', 'santa monica', 'los chaguaramos', 'chaguaramos'] },
    { id: 'panamericana', nombre: 'Carretera Panamericana (Km 9 – Km 11)', municipio: 'Los Salias / IVIC', modo: 'ivic', lat: 10.4068, lng: -66.9611,
      aliases: ['panamericana', 'km 9', 'kilometro 9', 'residencia', 'entrada del ivic', 'san antonio'] }
  ];

  function haversineMeters(lat1, lng1, lat2, lng2) {
    const occ = global.MoviLegacy && global.MoviLegacy.occupancy;
    if (occ && typeof occ.haversineMeters === 'function') {
      return occ.haversineMeters(lat1, lng1, lat2, lng2);
    }
    const R = 6371000;
    const rad = (d) => (d * Math.PI) / 180;
    const dLat = rad(lat2 - lat1);
    const dLng = rad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function stripAccents(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function phoneticKey(str) {
    return stripAccents(str)
      .replace(/\b(el|la|los|las|de|del|al|un|una|en)\b/g, ' ')
      .replace(/qu/g, 'k')
      .replace(/c(?=[ei])/g, 's')
      .replace(/c/g, 'k')
      .replace(/z/g, 's')
      .replace(/v/g, 'b')
      .replace(/ll/g, 'y')
      .replace(/h/g, '')
      .replace(/(.)\1+/g, '$1')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
      .join(' ');
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    const m = a.length;
    const n = b.length;
    if (!m) return n;
    if (!n) return m;
    const dp = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
      let prev = i - 1;
      dp[0] = i;
      for (let j = 1; j <= n; j++) {
        const tmp = dp[j];
        dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
        prev = tmp;
      }
    }
    return dp[n];
  }

  function similarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const maxLen = Math.max(a.length, b.length);
    return maxLen ? 1 - levenshtein(a, b) / maxLen : 0;
  }

  function cleanNavigationIntent(raw) {
    let s = stripAccents(raw);
    const leadPatterns = [
      /^(oye\s+movi|hola\s+movi|movi)\s+/i,
      /^(por\s+favor|porfa|disculpa)\s+/i,
      /^(quiero\s+ir|necesito\s+ir|voy|me\s+gustaria\s+ir|quisiera\s+ir|llevame|llevarme|llevanos|traeme|ruta|buscame\s+(?:una\s+)?ruta|buscar\s+(?:una\s+)?ruta|ponme|pon|busca|buscar|muestrame|ir|vamos)\s+(?=(?:de|desde)\s+)/i,
      /^(quiero\s+ir|necesito\s+ir|voy|me\s+gustaria\s+ir|quisiera\s+ir)\s+(a|para|hasta|hacia)\s+/i,
      /^(llevame|llevarme|llevanos|traeme)\s+(a|para|hasta|hacia)\s+/i,
      /^(como\s+llego|como\s+voy|ruta|buscame\s+(?:una\s+)?ruta|buscar\s+(?:una\s+)?ruta|dime\s+la\s+ruta)\s+(a|para|hasta|hacia|de)\s+/i,
      /^(ponme|pon|busca|buscar|muestrame|ir|vamos)\s+(a|para|hasta|hacia|en)?\s*/i,
      /^(hacia|hasta|para|a)\s+/i
    ];
    for (let pass = 0; pass < 3; pass++) {
      for (const re of leadPatterns) s = s.replace(re, '').trim();
    }
    return s.replace(/\s+(por\s+favor|porfa|gracias)$/i, '').trim();
  }

  function extractOriginDestination(raw) {
    const cleaned = cleanNavigationIntent(raw);
    const m = cleaned.match(/^(?:salgo\s+)?(?:de|desde)\s+(.+?)\s+(?:a|hasta|para|hacia|voy\s+a|voy\s+para)\s+(.+)$/i);
    if (m) {
      return {
        originRaw: cleanNavigationIntent(m[1]).replace(/^(el|la|los|las)\s+/i, '').trim(),
        destRaw: cleanNavigationIntent(m[2]).replace(/^(el|la|los|las)\s+/i, '').trim()
      };
    }
    return {
      originRaw: null,
      destRaw: cleaned.replace(/^(el|la|los|las)\s+/i, '').trim()
    };
  }

  function getRouteStops(route) {
    if (!route) return [];
    const list = Array.isArray(route.paradas) ? route.paradas : (Array.isArray(route.stops) ? route.stops : []);
    return list.map((s, idx) => ({ ...s, orden: Number.isFinite(s.orden) ? s.orden : idx + 1 }));
  }

  function buildDestinationCatalog(routes = []) {
    const map = new Map();
    const add = (item) => {
      const k = stripAccents(item && item.nombre);
      if (!k || map.has(k)) return;
      map.set(k, item);
    };

    for (const r of routes) {
      for (const p of getRouteStops(r)) {
        if (!p || !p.nombre) continue;
        const lat = p.lat;
        const lng = p.lng ?? p.lon;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        add({
          id: p.id || stripAccents(p.nombre),
          stopId: p.id || null,
          routeId: r.id || null,
          routeName: r.nombre || '',
          nombre: p.nombre,
          tipo: 'parada',
          modo: 'ivic',
          lat,
          lng,
          aliases: [p.nombre, p.plus_code || '', p.id || ''].filter(Boolean)
        });
      }
    }

    const mcGeo = global.RUTAPP_GEO || null;
    if (mcGeo && Array.isArray(mcGeo.poi)) {
      for (const p of mcGeo.poi) {
        if (!p || !p[0]) continue;
        add({
          id: 'poi-' + stripAccents(p[0]).replace(/\s+/g, '-'),
          nombre: p[0],
          tipo: 'poi',
          modo: 'ccs',
          lat: p[1],
          lng: p[2],
          aliases: [p[0]]
        });
      }
    }

    for (const d of CARACAS_DESTINATIONS) add({ ...d, tipo: d.tipo || 'zona' });
    return Array.from(map.values());
  }

  function scoreCandidate(queryRaw, item) {
    const qNorm = stripAccents(queryRaw);
    const qPhon = phoneticKey(queryRaw);
    if (!qNorm) return 0;

    const variants = [item.nombre, ...(item.aliases || [])].filter(Boolean);
    let best = 0;
    for (const v of variants) {
      const vNorm = stripAccents(v);
      const vPhon = phoneticKey(v);
      if (!vNorm) continue;
      if (qNorm === vNorm || (qPhon && qPhon === vPhon)) return 1.0;

      if (vNorm.includes(qNorm) && qNorm.length >= 3) {
        best = Math.max(best, 0.84 + Math.min(0.14, (qNorm.length / vNorm.length) * 0.14));
      } else if (qNorm.includes(vNorm) && vNorm.length >= 3) {
        best = Math.max(best, 0.82 + Math.min(0.12, (vNorm.length / qNorm.length) * 0.12));
      }

      if (vPhon && qPhon) {
        if (vPhon.includes(qPhon) && qPhon.length >= 3) {
          best = Math.max(best, 0.80 + Math.min(0.12, (qPhon.length / vPhon.length) * 0.12));
        } else if (qPhon.includes(vPhon) && vPhon.length >= 3) {
          best = Math.max(best, 0.78 + Math.min(0.10, (vPhon.length / qPhon.length) * 0.10));
        }
      }

      const qTokens = qPhon ? qPhon.split(' ') : [];
      const vTokens = vPhon ? vPhon.split(' ') : [];
      if (qTokens.length && vTokens.length) {
        let tokenHits = 0;
        for (const qt of qTokens) {
          let topT = 0;
          for (const vt of vTokens) topT = Math.max(topT, similarity(qt, vt));
          if (topT >= 0.78) tokenHits += topT;
        }
        best = Math.max(best, (tokenHits / Math.max(qTokens.length, vTokens.length)) * 0.92);
      }

      best = Math.max(best, similarity(qNorm, vNorm) * 0.9, similarity(qPhon, vPhon) * 0.94);
    }
    return Number(best.toFixed(4));
  }

  function matchBestFromHypotheses(hypotheses, catalog) {
    const list = (Array.isArray(hypotheses) ? hypotheses : [hypotheses]).filter(Boolean);
    if (!list.length) return { matches: [], cleanQuery: '' };

    const bestByItem = new Map();
    let primaryClean = '';
    list.forEach((hyp, idx) => {
      const clean = cleanNavigationIntent(hyp).replace(/^(el|la|los|las)\s+/i, '').trim();
      if (idx === 0) primaryClean = clean;
      if (!clean) return;
      const altPenalty = idx * 0.03;
      for (const item of catalog) {
        const s = Math.max(0, scoreCandidate(clean, item) - altPenalty);
        const prev = bestByItem.get(item.id);
        if (!prev || s > prev.score) bestByItem.set(item.id, { item, score: s, matchedQuery: clean });
      }
    });

    const ranked = Array.from(bestByItem.values())
      .filter((x) => x.score >= 0.50)
      .sort((a, b) => b.score - a.score);

    return { matches: ranked, cleanQuery: primaryClean };
  }

  function parseDestinationVoice(hypothesesInput, routes = []) {
    const hyps = (Array.isArray(hypothesesInput) ? hypothesesInput : [hypothesesInput])
      .map((x) => String(x || '').trim())
      .filter(Boolean);
    if (!hyps.length) {
      return { status: 'empty', error: 'No te escuché bien, intenta de nuevo.' };
    }

    const catalog = buildDestinationCatalog(routes);
    const firstSplit = extractOriginDestination(hyps[0]);
    let originMatch = null;
    if (firstSplit.originRaw) {
      const oRes = matchBestFromHypotheses([firstSplit.originRaw], catalog);
      originMatch = (oRes.matches[0] && oRes.matches[0].item) || {
        id: 'origin-custom',
        nombre: firstSplit.originRaw,
        tipo: 'geocoder',
        modo: 'ccs'
      };
    }

    const destHyps = hyps.map((h) => extractOriginDestination(h).destRaw).filter(Boolean);
    const { matches, cleanQuery } = matchBestFromHypotheses(destHyps.length ? destHyps : hyps, catalog);
    const queryText = firstSplit.destRaw || cleanQuery || hyps[0];

    if (!matches.length) {
      return {
        status: 'fallback',
        raw: hyps[0],
        query: queryText,
        origin: originMatch,
        destination: {
          id: 'geocoder-' + stripAccents(queryText).replace(/\s+/g, '-'),
          nombre: queryText,
          tipo: 'geocoder',
          modo: 'ccs',
          query: queryText
        },
        candidates: []
      };
    }

    const top = matches[0];
    const second = matches[1];
    const closeRunnerUps = matches.slice(0, 3).filter((m) => top.score - m.score <= 0.11 && m.score >= 0.52);

    if (top.score >= 0.70 && (!second || top.score - second.score >= 0.12 || top.score >= 0.95)) {
      return { status: 'confirmed', raw: hyps[0], query: queryText, score: top.score, origin: originMatch, destination: top.item, candidates: [] };
    }
    if (closeRunnerUps.length >= 2) {
      return { status: 'ambiguous', raw: hyps[0], query: queryText, origin: originMatch, destination: top.item, candidates: closeRunnerUps.map((c) => c.item) };
    }
    if (top.score >= 0.54) {
      return { status: 'confirmed', raw: hyps[0], query: queryText, score: top.score, origin: originMatch, destination: top.item, candidates: [] };
    }
    return {
      status: 'fallback',
      raw: hyps[0],
      query: queryText,
      origin: originMatch,
      destination: {
        id: 'geocoder-' + stripAccents(queryText).replace(/\s+/g, '-'),
        nombre: queryText,
        tipo: 'geocoder',
        modo: 'ccs',
        query: queryText
      },
      candidates: []
    };
  }

  function formatEtaClock(ms) {
    try {
      return new Date(ms).toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' });
    } catch (_) {
      return '';
    }
  }

  function estimateTravelMinutes(distanceMeters, speedKmh = URBAN_AVG_SPEED_KMH) {
    const v = Math.max(8, Number(speedKmh) || URBAN_AVG_SPEED_KMH);
    return Math.max(1, Math.round(((distanceMeters / 1000) / v) * 60));
  }

  function routePathDistanceMeters(stops) {
    if (!stops || stops.length < 2) return 0;
    let total = 0;
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1];
      const b = stops[i];
      const latA = a.lat;
      const lngA = a.lng ?? a.lon;
      const latB = b.lat;
      const lngB = b.lng ?? b.lon;
      if (Number.isFinite(latA) && Number.isFinite(lngA) && Number.isFinite(latB) && Number.isFinite(lngB)) {
        total += haversineMeters(latA, lngA, latB, lngB);
      }
    }
    return total;
  }

  function analyzeDestinationRoutes({ destination, origin, routes = [], liveUnits = [], userPos = null, now = Date.now() }) {
    if (!destination) return null;
    const destNorm = stripAccents(destination.nombre);
    const destLat = destination.lat;
    const destLng = destination.lng ?? destination.lon;

    const matchingRoutes = [];
    for (const r of routes) {
      const stops = getRouteStops(r).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng ?? s.lon));
      if (!stops.length) continue;

      let destStop = stops.find((s) =>
        (destination.stopId && s.id === destination.stopId) ||
        (destination.id && s.id === destination.id) ||
        stripAccents(s.nombre) === destNorm
      );
      if (!destStop && Number.isFinite(destLat) && Number.isFinite(destLng)) {
        let bestD = Infinity;
        for (const s of stops) {
          const d = haversineMeters(destLat, destLng, s.lat, s.lng ?? s.lon);
          if (d <= 450 && d < bestD) { bestD = d; destStop = s; }
        }
      }
      if (!destStop) continue;

      let originStop = stops[0];
      const refOrigin = (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng ?? origin.lon))
        ? { lat: origin.lat, lng: origin.lng ?? origin.lon }
        : (userPos && Number.isFinite(userPos.lat) && Number.isFinite(userPos.lng ?? userPos.lon))
          ? { lat: userPos.lat, lng: userPos.lng ?? userPos.lon }
          : null;

      if (refOrigin) {
        let bestO = Infinity;
        for (const s of stops) {
          if (s.orden > destStop.orden) continue;
          const d = haversineMeters(refOrigin.lat, refOrigin.lng, s.lat, s.lng ?? s.lon);
          if (d < bestO) { bestO = d; originStop = s; }
        }
      }
      if (originStop.orden > destStop.orden) originStop = stops[0];

      const segmentStops = stops.filter((s) => s.orden >= originStop.orden && s.orden <= destStop.orden);
      const distM = routePathDistanceMeters(segmentStops);
      const tripMinutes = Math.max(2, estimateTravelMinutes(distM, URBAN_AVG_SPEED_KMH) + Math.max(0, segmentStops.length - 1));
      const etaArrivalLabel = formatEtaClock(now + tripMinutes * 60000);

      const activeGpsUnits = (liveUnits || []).filter((u) =>
        u.live && u.live.src === 'gps' && (now - u.live.ts < 30000) && (!r.unidad || u.id === r.unidad)
      );

      let closestUnit = null;
      let closestEtaMin = null;
      for (const u of activeGpsUnits) {
        const dToBoard = haversineMeters(u.live.lat, u.live.lon, originStop.lat, originStop.lng ?? originStop.lon);
        const liveKmh = u.live.speed != null && u.live.speed * 3.6 > 5 ? u.live.speed * 3.6 : URBAN_AVG_SPEED_KMH;
        const etaMin = estimateTravelMinutes(dToBoard, liveKmh);
        if (closestEtaMin === null || etaMin < closestEtaMin) {
          closestEtaMin = etaMin;
          closestUnit = u;
        }
      }

      matchingRoutes.push({
        route: r,
        originStop,
        destStop,
        segmentStops,
        tripMinutes,
        etaArrivalLabel,
        activeGpsUnits,
        closestUnit,
        closestEtaMin
      });
    }

    if (!matchingRoutes.length) {
      return {
        hasRoutes: false,
        destination,
        emptyTitle: `No hay rutas disponibles hacia «${destination.nombre}» por el momento`,
        availableRoutes: routes
      };
    }

    return {
      hasRoutes: true,
      destination,
      matches: matchingRoutes,
      primary: matchingRoutes[0]
    };
  }

  const MoviRoutePlanner = {
    URBAN_AVG_SPEED_KMH,
    CARACAS_DESTINATIONS,
    stripAccents,
    phoneticKey,
    levenshtein,
    similarity,
    cleanIntent: cleanNavigationIntent,
    extractOriginDestination,
    buildCatalog: buildDestinationCatalog,
    parse: parseDestinationVoice,
    formatEtaClock,
    estimateTravelMinutes,
    routePathDistanceMeters,
    analyzeDestinationRoutes
  };

  global.MoviLegacy = Object.assign(global.MoviLegacy || {}, { routePlanner: MoviRoutePlanner });
})(typeof window !== 'undefined' ? window : globalThis);
