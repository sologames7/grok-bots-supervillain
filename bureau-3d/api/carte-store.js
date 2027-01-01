import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXAMPLE_PATH = path.join(__dirname, '..', 'src', 'carte', 'exemple.json');
const ATTEMPT_LIMIT = 10;
const ATTEMPT_WINDOW_MS = 60_000;
const DUMMY_HASH = '0'.repeat(64);

let pool = null;
let poolReady = null;
let testCatalog = null;
const memoryProgress = new Map();
const attempts = new Map();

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

export function normalizeAnswer(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function hashAnswer(value) {
  return createHash('sha256').update(normalizeAnswer(value)).digest('hex');
}

/** Compare two SHA-256 hex digests without leaking the mismatch position. */
export function hashesEqual(left, right) {
  const a = Buffer.from(String(left || '').toLowerCase(), 'utf8');
  const b = Buffer.from(String(right || '').toLowerCase(), 'utf8');
  if (a.length !== 64 || b.length !== 64 || a.length !== b.length) {
    const dummy = Buffer.from(DUMMY_HASH, 'utf8');
    timingSafeEqual(dummy, dummy);
    return false;
  }
  return timingSafeEqual(a, b);
}

export function allowAttempt(userId, now = Date.now()) {
  const key = String(userId || 'token');
  const recent = (attempts.get(key) || []).filter((stamp) => now - stamp < ATTEMPT_WINDOW_MS);
  if (recent.length >= ATTEMPT_LIMIT) {
    attempts.set(key, recent);
    return false;
  }
  recent.push(now);
  attempts.set(key, recent);
  return true;
}

export function resetAttempts() {
  attempts.clear();
}

export function setCatalogForTests(catalog) {
  testCatalog = catalog;
  memoryProgress.clear();
  attempts.clear();
}

function exampleCatalog() {
  const raw = JSON.parse(readFileSync(EXAMPLE_PATH, 'utf8'));
  return { ...raw, exemple: true };
}

async function ensureTables(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS grokbot.carte_enigmes (
    id TEXT PRIMARY KEY,
    nom TEXT NOT NULL,
    enigme TEXT NOT NULL,
    reponse_hash TEXT NOT NULL,
    lieu_x DOUBLE PRECISION NOT NULL,
    lieu_y DOUBLE PRECISION NOT NULL,
    poste_x DOUBLE PRECISION,
    poste_y DOUBLE PRECISION,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS grokbot.carte_progress (
    user_id TEXT NOT NULL,
    merchant_id TEXT NOT NULL,
    solved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, merchant_id)
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS grokbot.carte_meta (
    id TEXT PRIMARY KEY,
    titre TEXT NOT NULL
  )`);
}

async function getPool() {
  const raw = process.env.FLEET_DB_URL || process.env.DATABASE_URL || '';
  if (!raw) return null;
  if (pool) return pool;
  if (!poolReady) {
    poolReady = (async () => {
      const next = new pg.Pool({ connectionString: sanitizeDbUrl(raw), max: 3 });
      await next.query('SELECT 1');
      try {
        await ensureTables(next);
      } catch {
        // The live tables already exist in grokbot. A denied CREATE must not hide them.
      }
      pool = next;
      return next;
    })().catch((error) => {
      poolReady = null;
      throw error;
    });
  }
  return poolReady;
}

async function readMeta(db) {
  try {
    const meta = await db.query(
      "SELECT titre, final_enigme, final_hash FROM grokbot.carte_meta WHERE id = 'final'"
    );
    return meta.rows[0] || {};
  } catch {
    const meta = await db.query("SELECT titre FROM grokbot.carte_meta WHERE id = 'final'");
    return meta.rows[0] || {};
  }
}

/** Full catalog, including hashes. Never send this object to the browser. */
export async function readCatalog() {
  if (testCatalog) return testCatalog;
  try {
    const db = await getPool();
    if (!db) return exampleCatalog();
    const result = await db.query(
      'SELECT id, nom, enigme, reponse_hash, lieu_x, lieu_y, poste_x, poste_y FROM grokbot.carte_enigmes ORDER BY id'
    );
    if (!result.rows.length) return exampleCatalog();
    const meta = await readMeta(db);
    return {
      exemple: false,
      final: {
        titre: meta.titre || 'Quête finale',
        enigme: meta.final_enigme || '',
        reponse_hash: meta.final_hash || '',
      },
      merchants: result.rows.map((row) => ({
        id: row.id,
        nom: row.nom,
        enigme: row.enigme,
        reponse_hash: row.reponse_hash,
        lieu: { x: Number(row.lieu_x), y: Number(row.lieu_y) },
        poste: row.poste_x == null ? undefined : { x: Number(row.poste_x), y: Number(row.poste_y) },
      })),
    };
  } catch {
    return exampleCatalog();
  }
}

export async function readProgress(userId) {
  if (testCatalog || !(process.env.FLEET_DB_URL || process.env.DATABASE_URL)) {
    return [...(memoryProgress.get(userId) || [])];
  }
  try {
    const db = await getPool();
    if (!db) return [...(memoryProgress.get(userId) || [])];
    const result = await db.query(
      'SELECT merchant_id FROM grokbot.carte_progress WHERE user_id = $1',
      [userId]
    );
    return result.rows.map((row) => row.merchant_id);
  } catch {
    return [...(memoryProgress.get(userId) || [])];
  }
}

function allMerchantsSolved(catalog, solved) {
  return catalog.merchants.length > 0 && catalog.merchants.every((merchant) => solved.has(merchant.id));
}

/** Browser payload: no hash, and the final riddle only after every merchant is solved. */
export async function publicCatalog(userId) {
  const catalog = await readCatalog();
  const solved = new Set(await readProgress(userId));
  const unlocked = allMerchantsSolved(catalog, solved);
  const finalDisponible = /^[a-f0-9]{64}$/.test(String(catalog.final?.reponse_hash || ''));
  const finalEnigme = unlocked && finalDisponible && catalog.final?.enigme ? String(catalog.final.enigme) : '';
  return {
    exemple: Boolean(catalog.exemple),
    merchants: catalog.merchants.map((merchant) => ({
      id: merchant.id,
      nom: merchant.nom,
      enigme: merchant.enigme,
      lieu: merchant.lieu,
      resolu: solved.has(merchant.id),
    })),
    final: {
      titre: catalog.final?.titre || 'Quête finale',
      final_disponible: finalDisponible,
      ...(finalEnigme ? { enigme: finalEnigme } : {}),
      resolu: solved.has('final'),
    },
  };
}

async function saveProgress(userId, merchantId) {
  const solved = new Set(await readProgress(userId));
  solved.add(merchantId);
  memoryProgress.set(userId, solved);
  if (testCatalog || !(process.env.FLEET_DB_URL || process.env.DATABASE_URL)) return;
  try {
    const db = await getPool();
    if (!db) return;
    await db.query(
      `INSERT INTO grokbot.carte_progress (user_id, merchant_id) VALUES ($1, $2)
       ON CONFLICT (user_id, merchant_id) DO NOTHING`,
      [userId, merchantId]
    );
  } catch {
    // Memory progress still records the solve when Neon is unreachable.
  }
}

export async function verifyAnswer(userId, merchantId, answer) {
  const catalog = await readCatalog();
  const solved = new Set(await readProgress(userId));
  let expected = DUMMY_HASH;
  let allowed = false;
  if (merchantId === 'final') {
    allowed = allMerchantsSolved(catalog, solved) && Boolean(catalog.final?.reponse_hash);
    expected = allowed ? catalog.final.reponse_hash : DUMMY_HASH;
  } else {
    const merchant = catalog.merchants.find((entry) => entry.id === merchantId);
    allowed = Boolean(merchant);
    expected = merchant?.reponse_hash || DUMMY_HASH;
  }
  const matches = hashesEqual(hashAnswer(answer), expected);
  if (!allowed || !matches) return { ok: false };
  await saveProgress(userId, merchantId);
  return { ok: true };
}

export async function solveMerchant(userId, merchantId, answer) {
  return verifyAnswer(userId, merchantId, answer);
}

export async function upsertEnigmes(catalog) {
  const db = await getPool();
  if (!db) throw new Error('FLEET_DB_URL ou DATABASE_URL manquant');
  for (const merchant of catalog.merchants) {
    const hash = merchant.reponse_hash || (merchant.reponse ? hashAnswer(merchant.reponse) : '');
    if (!merchant.id || !merchant.nom || !merchant.enigme || !/^[a-f0-9]{64}$/.test(hash)) {
      throw new Error('Entrée incomplète');
    }
    await db.query(
      `INSERT INTO grokbot.carte_enigmes (id, nom, enigme, reponse_hash, lieu_x, lieu_y, poste_x, poste_y, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (id) DO UPDATE SET
         nom = EXCLUDED.nom,
         enigme = EXCLUDED.enigme,
         reponse_hash = EXCLUDED.reponse_hash,
         lieu_x = EXCLUDED.lieu_x,
         lieu_y = EXCLUDED.lieu_y,
         poste_x = EXCLUDED.poste_x,
         poste_y = EXCLUDED.poste_y,
         updated_at = NOW()`,
      [
        merchant.id,
        merchant.nom,
        merchant.enigme,
        hash,
        merchant.lieu.x,
        merchant.lieu.y,
        merchant.poste?.x ?? null,
        merchant.poste?.y ?? null,
      ]
    );
  }
  if (catalog.final?.titre) {
    await db.query(
      `INSERT INTO grokbot.carte_meta (id, titre) VALUES ('final', $1)
       ON CONFLICT (id) DO UPDATE SET titre = EXCLUDED.titre`,
      [catalog.final.titre]
    );
  }
  const finalHash = catalog.final?.reponse_hash || (catalog.final?.reponse ? hashAnswer(catalog.final.reponse) : '');
  if (catalog.final?.enigme && /^[a-f0-9]{64}$/.test(finalHash)) {
    await db.query(
      `UPDATE grokbot.carte_meta
       SET final_enigme = $1, final_hash = $2
       WHERE id = 'final'`,
      [catalog.final.enigme, finalHash]
    );
  }
  return catalog.merchants.length;
}
