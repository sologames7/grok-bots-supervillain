import crypto from 'node:crypto';
import pg from 'pg';

export const MAX_CONSOLE_TEXT = 4000;
export const CONSOLE_RATE_LIMIT = 8;
export const CONSOLE_RATE_WINDOW_MS = 60_000;
export const BOT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const memory = [];
let memoryId = 1;
let pool = null;
let poolReady = null;

export function stationEnvKey(botId) {
  return String(botId || '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
}

export function webhookConfig(botId, env = process.env) {
  const key = stationEnvKey(botId);
  const url = String(env[`CONSOLE_WEBHOOK_URL_${key}`] || '').trim();
  const secret = String(env[`CONSOLE_WEBHOOK_SECRET_${key}`] || '').trim();
  return {
    key,
    url,
    secret,
    connected: Boolean(url && secret && /^https?:\/\//i.test(url)),
  };
}

export function signBody(secret, body) {
  return crypto.createHmac('sha256', String(secret)).update(String(body)).digest('hex');
}

export function signatureHeader(env = process.env) {
  const name = String(env.CONSOLE_WEBHOOK_SIGNATURE_HEADER || 'X-Console-Signature').trim() || 'X-Console-Signature';
  const prefix = env.CONSOLE_WEBHOOK_SIGNATURE_PREFIX === undefined
    ? 'sha256='
    : String(env.CONSOLE_WEBHOOK_SIGNATURE_PREFIX);
  return { name, prefix };
}

export function validateBotId(botId) {
  return typeof botId === 'string' && BOT_ID_RE.test(botId);
}

export function validateText(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > MAX_CONSOLE_TEXT) return null;
  return trimmed;
}

export function createRateLimiter({
  limit = CONSOLE_RATE_LIMIT,
  windowMs = CONSOLE_RATE_WINDOW_MS,
  now = () => Date.now(),
} = {}) {
  const hits = new Map();
  return function allow(key) {
    const stamp = now();
    const recent = (hits.get(key) || []).filter((entry) => stamp - entry < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    recent.push(stamp);
    hits.set(key, recent);
    return true;
  };
}

export const consoleRateLimiter = createRateLimiter();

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

export async function ensureConsoleTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS console_messages (
      id BIGSERIAL PRIMARY KEY,
      bot_id TEXT NOT NULL,
      direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
      text TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await client.query(`
    CREATE INDEX IF NOT EXISTS console_messages_bot_created_idx
      ON console_messages (bot_id, created_at)
  `);
}

export function setConsolePool(nextPool) {
  pool = nextPool;
  poolReady = null;
}

async function getPool() {
  if (pool) return pool;
  const raw = process.env.FLEET_DB_URL || process.env.DATABASE_URL || '';
  if (!raw) return null;
  if (!poolReady) {
    poolReady = (async () => {
      const next = new pg.Pool({
        connectionString: sanitizeDbUrl(raw),
        ssl: { rejectUnauthorized: false },
        max: 3,
      });
      await ensureConsoleTable(next);
      pool = next;
      return next;
    })().catch((error) => {
      poolReady = null;
      throw error;
    });
  }
  return poolReady;
}

function publicMessage(row) {
  return {
    id: Number(row.id),
    botId: row.bot_id || row.botId,
    direction: row.direction,
    text: row.text,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at || row.createdAt),
  };
}

export async function insertConsoleMessage(botId, direction, text) {
  const db = await getPool().catch(() => null);
  if (db) {
    const result = await db.query(
      `INSERT INTO console_messages (bot_id, direction, text)
       VALUES ($1, $2, $3)
       RETURNING id, bot_id, direction, text, created_at`,
      [botId, direction, text]
    );
    return publicMessage(result.rows[0]);
  }
  const row = {
    id: memoryId++,
    bot_id: botId,
    direction,
    text,
    created_at: new Date().toISOString(),
  };
  memory.push(row);
  return publicMessage(row);
}

export async function listConsoleThread(botId) {
  const db = await getPool().catch(() => null);
  if (db) {
    const result = await db.query(
      `SELECT id, bot_id, direction, text, created_at
       FROM console_messages
       WHERE bot_id = $1
       ORDER BY created_at ASC, id ASC
       LIMIT 200`,
      [botId]
    );
    return result.rows.map(publicMessage);
  }
  return memory.filter((row) => row.bot_id === botId).slice(-200).map(publicMessage);
}

export async function relayWebhook(botId, text, env = process.env, fetchImpl = fetch) {
  const config = webhookConfig(botId, env);
  if (!config.connected) return { ok: false, reason: 'not_connected' };
  const body = JSON.stringify({ botId, text, sentAt: new Date().toISOString() });
  const header = signatureHeader(env);
  const response = await fetchImpl(config.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [header.name]: `${header.prefix}${signBody(config.secret, body)}`,
    },
    body,
    signal: AbortSignal.timeout(8000),
  });
  return { ok: response.ok, status: response.status };
}

export function resetConsoleMemory() {
  memory.length = 0;
  memoryId = 1;
}
