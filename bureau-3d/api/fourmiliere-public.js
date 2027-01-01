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

function parisDateOf(value) {
  const stamp = Date.parse(String(value || ''));
  if (!Number.isFinite(stamp)) return '';
  return parisCalendarDate(stamp);
}

function working(bot) {
  if (bot.actif_aujourdhui === true) return true;
  if (bot.etat === 'actif') return true;
  return String(bot.status || '').toLowerCase() === 'working';
}

/**
 * A live bot counts as active on the snapshot day only when its last update
 * falls on that Paris calendar day. Updates from the current day are ignored.
 * The snapshot itself is dated J-1 and served with a 24 hour HTTP cache.
 */
export function activeOnSnapshot(bot, snapshotDate, now = Date.now()) {
  const stamp = Date.parse(String(bot.updated_at || ''));
  if (!Number.isFinite(stamp)) return false;
  const day = parisDateOf(bot.updated_at);
  if (day !== snapshotDate) return false;
  if (day === parisCalendarDate(now)) return false;
  return working(bot);
}

/**
 * Public sanitizer. Live bots are kept only when their id is on the allowlist.
 * Example data is the labelled fallback and does not use the allowlist.
 * Names are not matched against fingerprints.
 */
export function sanitizePublicFourmiliere(payload, now = Date.now(), ids = publicFourmiliereIds()) {
  const snapshotDate = publicSnapshotDate(now);
  const exemple = Boolean(payload && typeof payload === 'object' && payload.exemple === true);
  const allow = new Set((ids || []).map((id) => String(id).trim()).filter(Boolean));
  const rows = payload && typeof payload === 'object' && Array.isArray(payload.bots) ? payload.bots : [];
  const bots = [];
  for (const item of rows) {
    if (!item || typeof item !== 'object' || item.groupe === true) continue;
    const nom = String(item.name || item.nom || '').trim();
    if (!nom) continue;
    if (!exemple) {
      const id = String(item.id || '').trim();
      if (!id || !allow.has(id)) continue;
    }
    const actif = exemple
      ? working(item)
      : activeOnSnapshot(item, snapshotDate, now);
    bots.push({
      nom,
      pole: String(item.pole || '').trim(),
      actif_aujourdhui: actif,
    });
  }
  return {
    exemple,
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
