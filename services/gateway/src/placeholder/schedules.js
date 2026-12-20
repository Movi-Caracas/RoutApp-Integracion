/**
 * Horarios en una fuente independiente del GeoJSON de transporte.
 * Las rutas declaradas usan salidas exactas; las restantes usan una estimación
 * explícitamente marcada como tal. No se usa GPS ni reloj acelerado.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PlaceholderDataError, PLACEHOLDER_FILES, resolvePlaceholderDir } from './contracts.js';

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAYS = new Set([0, 1, 2, 3, 4, 5, 6]);
const WEEKDAY = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function minutesOf(value, label) {
  const match = HHMM.exec(String(value || ''));
  if (!match) throw new PlaceholderDataError(`${label}: hora inválida "${value}"; use HH:MM (00:00–23:59).`);
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatMinutes(value) {
  const normalized = ((Math.trunc(value) % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
}

function validateDays(days, label) {
  if (days === undefined) return [0, 1, 2, 3, 4, 5, 6];
  if (!Array.isArray(days) || days.some((day) => !Number.isInteger(day) || !DAYS.has(day))) {
    throw new PlaceholderDataError(`${label}: days debe ser un arreglo de enteros 0..6.`);
  }
  return Array.from(new Set(days)).sort((a, b) => a - b);
}

function validateEstimate(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new PlaceholderDataError(`${label} debe ser un objeto.`);
  }
  const first = minutesOf(value.first, `${label}.first`);
  const last = minutesOf(value.last, `${label}.last`);
  const headway = Number(value.headway_min);
  if (last < first || !Number.isFinite(headway) || headway <= 0) {
    throw new PlaceholderDataError(`${label}: intervalo de servicio inválido.`);
  }
  return { first, last, headway_min: headway };
}

export function validateScheduleDoc(raw) {
  const label = PLACEHOLDER_FILES.schedules;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new PlaceholderDataError(`${label} debe ser un objeto.`);
  }
  const timezone = String(raw.timezone || 'America/Caracas');
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
  } catch {
    throw new PlaceholderDataError(`${label}: timezone inválido.`);
  }
  if (!raw.routes || typeof raw.routes !== 'object' || Array.isArray(raw.routes)) {
    throw new PlaceholderDataError(`${label}: routes debe ser un objeto.`);
  }
  const routes = {};
  for (const [id, value] of Object.entries(raw.routes)) {
    if (!id.trim() || !value || typeof value !== 'object' || !Array.isArray(value.departures) || !value.departures.length) {
      throw new PlaceholderDataError(`${label}.routes.${id}: departures debe ser un arreglo no vacío.`);
    }
    routes[id] = {
      days: validateDays(value.days, `${label}.routes.${id}.days`),
      departures: value.departures.map((time) => minutesOf(time, `${label}.routes.${id}.departures`))
    };
  }
  if (!raw.estimates || !raw.estimates.default) {
    throw new PlaceholderDataError(`${label}: estimates.default es obligatorio.`);
  }
  const estimates = {
    default: validateEstimate(raw.estimates.default, `${label}.estimates.default`),
    routes: {}
  };
  for (const [id, value] of Object.entries(raw.estimates.routes || {})) {
    estimates.routes[id] = validateEstimate(value, `${label}.estimates.routes.${id}`);
  }
  return { timezone, routes, estimates };
}

export function loadScheduleDoc(dataDir) {
  const filePath = path.join(resolvePlaceholderDir(dataDir), PLACEHOLDER_FILES.schedules);
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    if (error instanceof SyntaxError) throw new PlaceholderDataError(`${PLACEHOLDER_FILES.schedules} no contiene JSON válido.`);
    throw new PlaceholderDataError(`No se pudo leer ${PLACEHOLDER_FILES.schedules}.`);
  }
  return validateScheduleDoc(raw);
}

/** Devuelve día local 0..6 y minutos desde medianoche en la zona indicada. */
export function localClock(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { day: WEEKDAY[values.weekday], minutes: Number(values.hour) * 60 + Number(values.minute) };
}

/**
 * Estado para una ruta. `source` distingue horario exacto de estimación.
 */
export function getRouteScheduleStatus(doc, routeId, now = new Date()) {
  const clock = localClock(now, doc.timezone);
  const scheduled = doc.routes[routeId];
  if (scheduled) {
    const activeToday = scheduled.days.includes(clock.day);
    const departures = Array.from(new Set(scheduled.departures)).sort((a, b) => a - b);
    const next = activeToday ? departures.find((value) => value >= clock.minutes) : undefined;
    return {
      route_id: routeId,
      source: 'scheduled',
      timezone: doc.timezone,
      service_day: activeToday,
      next_departure: next === undefined ? null : formatMinutes(next),
      wait_minutes: next === undefined ? null : next - clock.minutes,
      today_departures: activeToday ? departures.map(formatMinutes) : [],
      estimated: false
    };
  }

  const estimate = doc.estimates.routes[routeId] || doc.estimates.default;
  let next = null;
  if (clock.minutes <= estimate.last) {
    if (clock.minutes <= estimate.first) next = estimate.first;
    else next = estimate.first + Math.ceil((clock.minutes - estimate.first) / estimate.headway_min) * estimate.headway_min;
    if (next > estimate.last) next = null;
  }
  return {
    route_id: routeId,
    source: 'estimated',
    timezone: doc.timezone,
    next_departure: next === null ? null : formatMinutes(next),
    wait_minutes: next === null ? null : next - clock.minutes,
    headway_min: estimate.headway_min,
    service_first: formatMinutes(estimate.first),
    service_last: formatMinutes(estimate.last),
    estimated: true,
    label: 'Tiempo estimado; no es una posición real de unidad'
  };
}
