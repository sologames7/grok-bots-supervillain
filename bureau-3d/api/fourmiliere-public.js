import { isProtectedName } from './protected-names.js';

/** Fields allowed on each public bot. Anything else is dropped. */
export const PUBLIC_BOT_FIELDS = ['nom', 'pole', 'etat', 'depuis'];

export function publicFourmiliereEnabled(env = process.env) {
  const value = String(env.FOURMILIERE_PUBLIC || '').trim().toLowerCase();
  return value === '1' || value === 'true' || value === 'on';
}

export function timeBucket(value, now = Date.now()) {
  const stamp = Date.parse(String(value || ''));
  if (!Number.isFinite(stamp)) return 'plus';
  const age = Math.max(0, now - stamp);
  if (age < 10 * 60_000) return '<10 min';
  if (age < 60 * 60_000) return '<1 h';
  return 'plus';
}

function activity(bot) {
  if (bot.etat === 'actif' || bot.etat === 'au repos') return bot.etat;
  return String(bot.status || '').toLowerCase() === 'working' ? 'actif' : 'au repos';
}

/**
 * Allowlist sanitizer for the shareable anthill.
 * Keeps display name, pole, activity, and a coarse time bucket.
 * Protected labels are omitted entirely.
 */
export function sanitizePublicFourmiliere(payload, now = Date.now(), hashes) {
  const rows = payload && typeof payload === 'object' && Array.isArray(payload.bots) ? payload.bots : [];
  const bots = [];
  for (const item of rows) {
    if (!item || typeof item !== 'object' || item.groupe === true) continue;
    const nom = String(item.name || item.nom || '').trim();
    if (!nom) continue;
    const hidden = hashes ? isProtectedName(nom, hashes) : isProtectedName(nom);
    if (hidden) continue;
    bots.push({
      nom,
      pole: String(item.pole || '').trim(),
      etat: activity(item),
      depuis: item.depuis === '<10 min' || item.depuis === '<1 h' || item.depuis === 'plus'
        ? item.depuis
        : timeBucket(item.updated_at, now),
    });
  }
  return {
    exemple: Boolean(payload && typeof payload === 'object' && payload.exemple === true),
    bots,
  };
}
