import { createHash } from 'node:crypto';
import pg from 'pg';

const NOM_SEUL = new Set([
  'c7406621ca7d301509a13fe975659fb647aa70ad85ec682ca0089ff776bce444',
  'ff5bb41cc788ab732e09809f327f15feba328be0dd1324ac51f0a4f1413278a5',
]);

let pool = null;

function sanitizeDbUrl(raw) {
  try {
    const parsed = new URL(raw);
    parsed.searchParams.delete('channel_binding');
    parsed.searchParams.delete('sslmode');
    return parsed.toString();
  } catch {
    return raw;
  }
}

export function normalizeLabel(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function labelHash(value) {
  return createHash('sha256').update(normalizeLabel(value)).digest('hex');
}

function genericVerb(value) {
  const verbe = typeof value === 'string' ? value.trim() : '';
  if (!verbe || !/^[\p{L}][\p{L}'’ -]{0,22}$/u.test(verbe)) return undefined;
  return verbe;
}

/** Drop verbs for the two name-only labels, and drop anything that is not a short verb. */
export function publicPayload(payload) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.bots)) return null;
  return {
    ...payload,
    bots: payload.bots.map((bot) => {
      if (!bot || typeof bot !== 'object') return bot;
      const nomSeul = NOM_SEUL.has(labelHash(bot.name || ''));
      const next = { ...bot, nom_seul: nomSeul };
      if (nomSeul) delete next.verbe;
      else if (next.verbe != null) next.verbe = genericVerb(next.verbe);
      delete next.task;
      delete next.currentTask;
      delete next.thought;
      return next;
    }),
  };
}

async function getPool() {
  const raw = process.env.FLEET_DB_URL || process.env.DATABASE_URL || '';
  if (!raw) return null;
  if (!pool) pool = new pg.Pool({ connectionString: sanitizeDbUrl(raw), max: 2 });
  return pool;
}

/** Read the live anthill row. Missing table or empty row returns null so the caller can keep its fallback. */
export async function readFourmiliereEtat() {
  try {
    const db = await getPool();
    if (!db) return null;
    const result = await db.query(
      "SELECT payload, updated_at FROM grokbot.fourmiliere_etat WHERE id = 'current'"
    );
    const row = result.rows[0];
    if (!row?.payload) return null;
    const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
    const published = publicPayload(payload);
    if (!published) return null;
    if (!published.generated_at && row.updated_at) {
      published.generated_at = new Date(row.updated_at).toISOString();
    }
    return published;
  } catch {
    return null;
  }
}
