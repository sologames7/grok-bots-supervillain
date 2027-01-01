import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXAMPLE_PATH = path.join(__dirname, '..', 'src', 'carte', 'exemple.json');

let pool = null;
let poolReady = null;
const memoryProgress = new Map();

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

function exampleCatalog() {
  const raw = JSON.parse(readFileSync(EXAMPLE_PATH, 'utf8'));
  return { ...raw, exemple: true };
}

async function ensureTables(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS carte_enigmes (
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
  await db.query(`CREATE TABLE IF NOT EXISTS carte_progress (
    user_id TEXT NOT NULL,
    merchant_id TEXT NOT NULL,
    solved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, merchant_id)
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS carte_meta (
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
      await ensureTables(next);
      pool = next;
      return next;
    })().catch((error) => {
      poolReady = null;
      throw error;
    });
  }
  return poolReady;
}

export async function readCatalog() {
  try {
    const db = await getPool();
    if (!db) return exampleCatalog();
    const result = await db.query(
      'SELECT id, nom, enigme, reponse_hash, lieu_x, lieu_y, poste_x, poste_y FROM carte_enigmes ORDER BY id'
    );
    if (!result.rows.length) return exampleCatalog();
    const meta = await db.query("SELECT titre FROM carte_meta WHERE id = 'final'");
    return {
      exemple: false,
      final: { titre: meta.rows[0]?.titre || 'Quête finale' },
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
  try {
    const db = await getPool();
    if (!db) return [...(memoryProgress.get(userId) || [])];
    const result = await db.query('SELECT merchant_id FROM carte_progress WHERE user_id = $1', [userId]);
    return result.rows.map((row) => row.merchant_id);
  } catch {
    return [...(memoryProgress.get(userId) || [])];
  }
}

export async function solveMerchant(userId, merchantId, answer) {
  const catalog = await readCatalog();
  const merchant = catalog.merchants.find((entry) => entry.id === merchantId);
  if (!merchant) return { ok: false, reason: 'missing' };
  if (hashAnswer(answer) !== merchant.reponse_hash) return { ok: false, reason: 'wrong' };
  const solved = new Set(await readProgress(userId));
  solved.add(merchantId);
  memoryProgress.set(userId, solved);
  try {
    const db = await getPool();
    if (db) {
      await db.query(
        `INSERT INTO carte_progress (user_id, merchant_id) VALUES ($1, $2)
         ON CONFLICT (user_id, merchant_id) DO NOTHING`,
        [userId, merchantId]
      );
    }
  } catch {
    // Memory progress still records the solve when Neon is unreachable.
  }
  return { ok: true, solved: [...solved], exemple: catalog.exemple };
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
      `INSERT INTO carte_enigmes (id, nom, enigme, reponse_hash, lieu_x, lieu_y, poste_x, poste_y, updated_at)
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
      `INSERT INTO carte_meta (id, titre) VALUES ('final', $1)
       ON CONFLICT (id) DO UPDATE SET titre = EXCLUDED.titre`,
      [catalog.final.titre]
    );
  }
  return catalog.merchants.length;
}
