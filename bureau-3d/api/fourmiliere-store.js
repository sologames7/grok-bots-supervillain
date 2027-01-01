import pg from 'pg';
import { isProtectedName } from './protected-names.js';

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

function genericVerb(value) {
  const verbe = typeof value === 'string' ? value.trim() : '';
  if (!verbe || !/^[\p{L}][\p{L}'’ -]{0,22}$/u.test(verbe)) return undefined;
  return verbe;
}

/** Drop verbs for the two name-only labels, and drop anything that is not a short verb. */
export function publicPayload(payload, hashes) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.bots)) return null;
  return {
    ...payload,
    bots: payload.bots.map((bot) => {
      if (!bot || typeof bot !== 'object') return bot;
      const nomSeul = hashes ? isProtectedName(bot.name || '', hashes) : isProtectedName(bot.name || '');
      if (nomSeul) {
        return { id: bot.id, name: bot.name, updated_at: bot.updated_at };
      }
      const next = { ...bot };
      if (next.verbe != null) next.verbe = genericVerb(next.verbe);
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

/** Read the public snapshot row as stored. The server does not rebuild this payload. */
export async function readPublicFourmiliereRow() {
  try {
    const db = await getPool();
    if (!db) return null;
    const result = await db.query(
      "SELECT payload FROM grokbot.fourmiliere_etat WHERE id = 'public'"
    );
    const row = result.rows[0];
    if (!row?.payload) return null;
    return typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
  } catch {
    return null;
  }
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
