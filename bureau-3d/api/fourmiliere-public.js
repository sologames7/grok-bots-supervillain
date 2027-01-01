import { isProtectedName } from './protected-names.js';

/** Fields allowed on each public bot. Anything else is dropped. */
export const PUBLIC_BOT_FIELDS = ['nom', 'pole', 'actif_aujourdhui'];

const PARIS = 'Europe/Paris';

export function publicFourmiliereEnabled(env = process.env) {
  const value = String(env.FOURMILIERE_PUBLIC || '').trim().toLowerCase();
  return value === '1' || value === 'true' || value === 'on';
}

/**
 * Direct paths of the public anthill page or its own assets.
 * These are never served as static files. The gated route is /fourmiliere/public.
 */
export function isPublicFourmiliereDirectPath(pathname) {
  let decoded = String(pathname || '').split('?')[0];
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    return true;
  }
  const lower = decoded.toLowerCase();
  return lower.includes('fourmiliere-public')
    || lower.includes('fourmilierepublic')
    || lower === '/src/fourmiliere/public.ts'
    || lower.startsWith('/src/fourmiliere/public.');
}

/** Built public bundle, served only when the flag is on. */
export function isPublicFourmiliereAssetPath(pathname) {
  const decoded = String(pathname || '').split('?')[0];
  return /^\/assets\/fourmilierePublic-[A-Za-z0-9_-]+\.js(\.map)?$/.test(decoded);
}

/** Comma-separated agent ids. Empty or absent means no live bot is public. */
export function publicFourmiliereIds(env = process.env) {
  return String(env.FOURMILIERE_PUBLIC_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

export function parisCalendarDate(now = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: PARIS,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(now));
}

/** Previous calendar day in Europe/Paris. The public snapshot is never dated today. */
export function publicSnapshotDate(now = Date.now()) {
  const [year, month, day] = parisCalendarDate(now).split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() - 1);
  const snapshot = utc.toISOString().slice(0, 10);
  if (snapshot >= parisCalendarDate(now)) {
    throw new Error('instantané public daté du jour courant');
  }
  return snapshot;
}

function working(bot) {
  if (bot.actif_aujourdhui === true) return true;
  if (bot.etat === 'actif') return true;
  return String(bot.status || '').toLowerCase() === 'working';
}

/** Calendar day in Europe/Paris, shifted back by `days`. */
export function parisDateMinus(now = Date.now(), days = 1) {
  const [year, month, day] = parisCalendarDate(now).split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() - days);
  return utc.toISOString().slice(0, 10);
}

/**
 * A stored public snapshot is usable only when it is dated J-1 or J-2.
 * Intentional gap: the accepted window is J-1 or J-2, and the EXEMPLE fallback
 * is dated J-1, so that fallback date changes at Paris midnight. This is accepted.
 */
export function publicSnapshotDateAllowed(date, now = Date.now()) {
  const value = String(date || '');
  return value === parisDateMinus(now, 1) || value === parisDateMinus(now, 2);
}

function textField(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** Group rows stay off the public route even when their id is allowlisted. */
export function isPublicGroupEntry(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.groupe === true) return true;
  if (Object.prototype.hasOwnProperty.call(item, 'type') && item.type != null && String(item.type).trim() !== '') {
    return String(item.type).trim() === 'groupe';
  }
  return textField(item.pole).toLowerCase() === 'groupe';
}

/**
 * Allowlist is required and never sufficient.
 * After the id filter, drop protected names, group rows, and rows missing nom or pole.
 */
export function publicEntryAllowed(item, hashes) {
  if (!item || typeof item !== 'object') return false;
  const nom = textField(item.nom);
  const pole = textField(item.pole);
  if (!nom || !pole) return false;
  if (hashes ? isProtectedName(nom, hashes) : isProtectedName(nom)) return false;
  if (isPublicGroupEntry(item)) return false;
  return true;
}

/**
 * Serve the stored public row. The server does not recompute activity.
 * Bots stay only when `agent_id` is on the allowlist, and `agent_id` is removed.
 * A missing row, a date outside J-1 and J-2, or an empty allowlist yields null
 * so the caller can serve EXEMPLE.
 */
export function publishStoredPublicSnapshot(row, now = Date.now(), ids = publicFourmiliereIds(), hashes) {
  if (!row || typeof row !== 'object') return null;
  const date = String(row.date_instantane || '');
  if (!publicSnapshotDateAllowed(date, now)) return null;
  const allow = new Set((ids || []).map((id) => String(id).trim()).filter(Boolean));
  if (allow.size === 0) return null;
  const rows = Array.isArray(row.bots) ? row.bots : [];
  const bots = [];
  for (const item of rows) {
    if (!item || typeof item !== 'object') continue;
    const agentId = String(item.agent_id || '').trim();
    if (!agentId || !allow.has(agentId)) continue;
    if (!publicEntryAllowed(item, hashes)) continue;
    bots.push({
      nom: textField(item.nom),
      pole: textField(item.pole),
      actif_aujourdhui: item.actif_aujourdhui === true,
    });
  }
  return {
    exemple: false,
    date_instantane: date,
    bots,
  };
}

/**
 * Labelled EXEMPLE fallback. It does not read live activity.
 */
export function sanitizePublicFourmiliere(payload, now = Date.now()) {
  const snapshotDate = publicSnapshotDate(now);
  const rows = payload && typeof payload === 'object' && Array.isArray(payload.bots) ? payload.bots : [];
  const bots = [];
  for (const item of rows) {
    if (!item || typeof item !== 'object') continue;
    const nom = textField(item.name) || textField(item.nom);
    const pole = textField(item.pole);
    if (!publicEntryAllowed({ ...item, nom, pole })) continue;
    bots.push({
      nom,
      pole,
      actif_aujourdhui: working(item),
    });
  }
  return {
    exemple: true,
    date_instantane: snapshotDate,
    bots,
  };
}

/** Keep only the public fields of an already sanitized payload. */
export function readPublicFourmiliere(payload, now = Date.now()) {
  const snapshotDate = publicSnapshotDate(now);
  const source = payload && typeof payload === 'object' ? payload : {};
  const date = String(source.date_instantane || '');
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date < parisCalendarDate(now) ? date : snapshotDate;
  const rows = Array.isArray(source.bots) ? source.bots : [];
  const bots = [];
  for (const item of rows) {
    if (!item || typeof item !== 'object') continue;
    const nom = String(item.nom || '').trim();
    if (!nom) continue;
    bots.push({
      nom,
      pole: String(item.pole || '').trim(),
      actif_aujourdhui: item.actif_aujourdhui === true,
    });
  }
  return {
    exemple: source.exemple === true,
    date_instantane: safeDate,
    bots,
  };
}
