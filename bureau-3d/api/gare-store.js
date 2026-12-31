import pg from 'pg';

const EMPTY_BOARD = {
  moteur1_eur: null,
  usage_cost: null,
  consignes: [],
  pending_decisions: 0,
  updated_at: null,
};

const MAX_CONSIGNES = 12;
const MAX_TEXT = 180;
const MAX_BOT = 64;
const MAX_STATUS = 32;

let memoryBoard = null;
let pool = null;
let poolReady = null;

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

function cleanText(value, max) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.length > max ? cleaned.slice(0, max) : cleaned;
}

function cleanNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.round(number * 100) / 100;
}

export function emptyBoard() {
  return { ...EMPTY_BOARD, consignes: [] };
}

export function normalizeBoard(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const consignes = Array.isArray(input.consignes) ? input.consignes : [];
  const cleaned = [];
  for (const item of consignes.slice(0, MAX_CONSIGNES)) {
    if (!item || typeof item !== 'object') continue;
    const text = cleanText(item.text, MAX_TEXT);
    const bot = cleanText(item.bot, MAX_BOT);
    const status = cleanText(item.status, MAX_STATUS);
    if (!text || !bot || !status) continue;
    cleaned.push({ text, bot, status });
  }
  const pending = Number(input.pending_decisions);
  if (!Number.isInteger(pending) || pending < 0 || pending > 9999) return null;
  const updated = typeof input.updated_at === 'string' && input.updated_at.trim()
    ? input.updated_at.trim().slice(0, 40)
    : new Date().toISOString();
  return {
    moteur1_eur: cleanNumber(input.moteur1_eur),
    usage_cost: cleanNumber(input.usage_cost),
    consignes: cleaned,
    pending_decisions: pending,
    updated_at: updated,
  };
}

export async function ensureGareTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS gare_board (
      id TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

export function setGarePool(nextPool) {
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
      await ensureGareTable(next);
      pool = next;
      return next;
    })().catch((error) => {
      poolReady = null;
      throw error;
    });
  }
  return poolReady;
}

export async function readGareBoard() {
  const db = await getPool().catch(() => null);
  if (db) {
    const result = await db.query(`SELECT payload FROM gare_board WHERE id = 'current'`);
    const payload = result.rows[0]?.payload;
    return normalizeBoard(payload) || emptyBoard();
  }
  return memoryBoard ? { ...memoryBoard, consignes: memoryBoard.consignes.map((item) => ({ ...item })) } : emptyBoard();
}

export async function writeGareBoard(input) {
  const board = normalizeBoard(input);
  if (!board) return null;
  const db = await getPool().catch(() => null);
  if (db) {
    await db.query(
      `INSERT INTO gare_board (id, payload, updated_at)
       VALUES ('current', $1::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`,
      [JSON.stringify(board)]
    );
    return board;
  }
  memoryBoard = board;
  return { ...board, consignes: board.consignes.map((item) => ({ ...item })) };
}

export function resetGareMemory() {
  memoryBoard = null;
}

export async function handleGareBoardRequest({ method, tokenOk, body }) {
  if (method === 'GET') {
    return { status: 200, body: await readGareBoard() };
  }
  if (method !== 'POST') {
    return { status: 405, body: { error: 'Method not allowed' } };
  }
  if (!tokenOk) {
    return { status: 401, body: { error: 'Unauthorized' } };
  }
  const board = await writeGareBoard(body);
  if (!board) {
    return { status: 400, body: { error: 'Invalid board' } };
  }
  return { status: 200, body: board };
}
