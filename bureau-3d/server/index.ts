import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import { getIdentity } from '../cursor/identity.ts';
import { listAssets, resolveAssetFile } from '../api/assets-store.js';
import { createStreamHub, writeSnapshotResponse } from './stream.ts';
import { handleConsoleRequest } from '../api/console-handler.js';
import { ensureConsoleTable, setConsolePool } from '../api/console-store.js';
import { ensureGareTable, handleGareBoardRequest, setGarePool } from '../api/gare-store.js';
import { allowAttempt, publicCatalog, readProgress, verifyAnswer } from '../api/carte-store.js';
import { publicPayload, readFourmiliereEtat } from '../api/fourmiliere-store.js';
import { isPublicFourmiliereAssetPath, isPublicFourmiliereDirectPath, publicFourmiliereEnabled } from '../api/fourmiliere-public.js';
import { publicFourmilierePayload } from '../api/fourmiliere/public.js';
import { publicBuiltAsset, readPublicBuiltHtml } from '../api/fourmiliere/public-files.js';

const { Pool } = pg;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT !== undefined && process.env.PORT !== ''
  ? Number(process.env.PORT)
  : process.env.NODE_ENV === 'production' ? 3000 : 3001;
const FLEET_SYNC_TOKEN = process.env.FLEET_SYNC_TOKEN || '';
const RAW_DB_URL = process.env.FLEET_DB_URL || process.env.DATABASE_URL || '';
const MAX_MODEL_SIZE = 25 * 1024 * 1024;
const MAX_PATCH_BODY = 8 * 1024;
const MAX_BIO_LENGTH = 500;
const POSITION_BOUND = 200;
const DB_POLL_INTERVAL = 3000;
const AGENT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const STATUSES = new Set(['active', 'idle', 'blocked', 'offline', 'archived']);
const HAIR_STYLES = new Set(['short', 'spiky', 'bob', 'bald', 'ponytail']);
const ACCESSORIES = new Set(['none', 'glasses', 'cap', 'headset', 'crown']);
const EXPRESSIONS = new Set(['happy', 'focused', 'chill', 'alert']);
const PATCH_FIELDS = new Set(['bio', 'position', 'mii', 'status']);
const MII_FIELDS = new Set(['skinColor', 'shirtColor', 'hairStyle', 'hairColor', 'accessory', 'expression']);
const POLE_COLORS = new Set(['violet', 'blue', 'orange', 'cyan', 'red', 'yellow', 'green']);
const DEFAULT_MII: MiiAppearance = {
  skinColor: '#f5d0c5',
  shirtColor: '#4a90d9',
  hairStyle: 'short',
  hairColor: '#3d2314',
  accessory: 'none',
  expression: 'happy',
};

interface MiiAppearance {
  skinColor: string;
  shirtColor: string;
  hairStyle: 'short' | 'spiky' | 'bob' | 'bald' | 'ponytail';
  hairColor: string;
  accessory: 'none' | 'glasses' | 'cap' | 'headset' | 'crown';
  expression: 'happy' | 'focused' | 'chill' | 'alert';
}

interface BotAgent {
  id: string;
  label: string;
  zone: string;
  status: 'active' | 'idle' | 'blocked' | 'offline' | 'archived';
  origin: string;
  activity: string;
  currentTask: string | null;
  lastThought: string | null;
  tokenQuota: { used: number; limit: number };
  about?: string;
  bio?: string | { base?: unknown; exploits?: unknown };
  position?: [number, number, number];
  mii?: MiiAppearance;
  usageShare?: number;
  group?: string;
  room?: string;
  pole?: string;
  color?: string;
  cradle?: boolean;
  isNew?: boolean;
  createdAt?: string;
}

interface CrewMember {
  id: string;
  label: string;
  group?: string;
  kind: 'human';
  room?: string;
  position?: [number, number, number];
}

interface FleetData {
  timestamp: string;
  agents: BotAgent[];
  crew?: CrewMember[];
  weeklyUsagePercent?: number;
  weeklyUsageResetsAt?: string;
  plan?: string;
  source?: 'neon' | 'example';
}

const DATA_DIR = path.join(__dirname, '..', 'data');
const LIVE_FLEET_PATH = path.join(DATA_DIR, 'fleet.live.json');
const LIVE_MODEL_PATH = path.join(DATA_DIR, 'current.glb');
const EXAMPLE_FLEET_PATH = path.join(__dirname, '..', 'public', 'data', 'fleet.example.json');
const DEFAULT_MODEL_PATH = path.join(__dirname, '..', 'public', 'models', 'hq-base.glb');
const DIST_DIR = path.join(__dirname, '..', 'dist');

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

let runtimeModelBuffer: Buffer | null = null;
let dbPool: pg.Pool | null = null;
let lastDbUpdatedAt: Date | null = null;
let lastDbError: string | null = null;
let dbInitInFlight: Promise<void> | null = null;

function sanitizeDbUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    parsed.searchParams.delete('channel_binding');
    parsed.searchParams.delete('sslmode');
    return parsed.toString();
  } catch {
    return raw;
  }
}

function safeDbError(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Database connection failed';
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted]');
}

function fleetSource(): 'neon' | 'example' {
  return dbPool ? 'neon' : 'example';
}

async function readCurrentFleet(
  pool: pg.Pool
): Promise<{ payload: FleetData; updated_at: Date } | null> {
  const queries = [
    `SELECT payload, updated_at FROM fleet_state WHERE id = 'current'`,
    `SELECT payload, updated_at FROM grokbot.fleet_state WHERE id = 'current'`,
    `SELECT payload, updated_at FROM public.fleet_state WHERE id = 'current'`,
  ];

  let newest: { payload: FleetData; updated_at: Date } | null = null;
  for (const sql of queries) {
    try {
      const result = await pool.query<{ payload: FleetData; updated_at: Date }>(sql);
      const row = result.rows[0];
      if (!row) continue;
      if (!newest || row.updated_at > newest.updated_at) newest = row;
    } catch {
      // A role may not see every schema. Keep the newest readable row.
    }
  }
  return newest;
}

function normalizeAgent(agent: BotAgent): BotAgent {
  const used = agent.tokenQuota?.used;
  const limit = agent.tokenQuota?.limit;
  return {
    ...agent,
    label: agent.label || agent.id,
    zone: agent.zone || '',
    origin: agent.origin || '',
    activity: agent.activity || '',
    currentTask: agent.currentTask ?? null,
    lastThought: agent.lastThought ?? null,
    status: STATUSES.has(agent.status) ? agent.status : 'offline',
    tokenQuota: {
      used: Number.isFinite(used) ? used : 0,
      limit: Number.isFinite(limit) ? limit : 0,
    },
    pole: typeof agent.pole === 'string' && agent.pole.trim() ? agent.pole.trim().slice(0, 48) : undefined,
    color: typeof agent.color === 'string' && POLE_COLORS.has(agent.color) ? agent.color : undefined,
    about: typeof agent.about === 'string' && agent.about.trim() ? agent.about.trim().slice(0, 400) : undefined,
    bio: normalizeBio(agent.bio),
    cradle: agent.cradle === true ? true : undefined,
    isNew: agent.isNew === true ? true : undefined,
    createdAt: typeof agent.createdAt === 'string' && agent.createdAt.trim() ? agent.createdAt.trim().slice(0, 40) : undefined,
  };
}

const EXPLOIT_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_EXPLOIT_TASK = 280;
const MAX_EXPLOITS = 200;

function normalizeBio(bio: BotAgent['bio']): BotAgent['bio'] {
  if (typeof bio === 'string') return bio;
  if (!bio || typeof bio !== 'object' || Array.isArray(bio)) return undefined;
  const base = Array.isArray(bio.base)
    ? bio.base.filter((line): line is string => typeof line === 'string').map((line) => line.trim()).filter(Boolean).slice(0, 12)
    : [];
  const exploits = Array.isArray(bio.exploits)
    ? bio.exploits
        .filter((exploit): exploit is { date: string; tache: string } => {
          if (!exploit || typeof exploit !== 'object') return false;
          const item = exploit as { date?: unknown; tache?: unknown };
          return typeof item.date === 'string' && typeof item.tache === 'string';
        })
        .map((exploit) => ({ date: exploit.date, tache: exploit.tache.trim() }))
        .filter((exploit) => EXPLOIT_DATE_RE.test(exploit.date) && exploit.tache)
        .slice(0, MAX_EXPLOITS)
    : [];
  return { base, exploits };
}

function isValidExploitDate(date: string): boolean {
  if (!EXPLOIT_DATE_RE.test(date)) return false;
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

function appendExploit(agent: BotAgent, date: string, tache: string): 'added' | 'duplicate' | 'full' {
  const current = normalizeBio(agent.bio);
  const structured = current && typeof current === 'object'
    ? current
    : { base: typeof current === 'string' && current.trim() ? [current.trim()] : [], exploits: [] };
  const bio = {
    base: Array.isArray(structured.base) ? structured.base.filter((line): line is string => typeof line === 'string') : [],
    exploits: Array.isArray(structured.exploits)
      ? structured.exploits.filter((exploit): exploit is { date: string; tache: string } => {
          return Boolean(exploit) && typeof exploit === 'object' && typeof exploit.date === 'string' && typeof exploit.tache === 'string';
        })
      : [],
  };

  if (bio.exploits.some((exploit) => exploit.date === date && exploit.tache === tache)) {
    return 'duplicate';
  }
  if (bio.exploits.length >= MAX_EXPLOITS) return 'full';
  bio.exploits.push({ date, tache });
  agent.bio = bio;
  return 'added';
}

function normalizeFleet(data: FleetData): FleetData {
  return {
    ...data,
    agents: Array.isArray(data.agents) ? data.agents.map(normalizeAgent) : [],
    crew: Array.isArray(data.crew)
      ? data.crew
          .filter((member) => member && typeof member.id === 'string' && member.id)
          .map((member) => ({
            ...member,
            label: member.label || member.id,
            kind: 'human' as const,
          }))
      : [],
  };
}

function fleetPayload(): FleetData {
  return { ...normalizeFleet(fleetData), source: fleetSource() };
}

async function initDatabase(): Promise<void> {
  if (!RAW_DB_URL) {
    console.log('FLEET_DB_URL not set, using in-memory/file storage');
    return;
  }

  if (dbInitInFlight) {
    await dbInitInFlight;
    return;
  }

  dbInitInFlight = (async () => {
    let pool: pg.Pool | null = null;
    try {
      pool = new Pool({
        connectionString: sanitizeDbUrl(RAW_DB_URL),
        ssl: { rejectUnauthorized: false },
        max: 5,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
      });

      await pool.query(`
      CREATE TABLE IF NOT EXISTS fleet_state (
        id TEXT PRIMARY KEY,
        payload JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

      await ensureConsoleTable(pool);
      setConsolePool(pool);
      await ensureGareTable(pool);
      setGarePool(pool);

      console.log('Database connected and table ensured');

      const row = await readCurrentFleet(pool);
      if (row) {
        fleetData = normalizeFleet(row.payload);
        lastDbUpdatedAt = row.updated_at;
        streamHub.publishFleet(fleetData);
        console.log('Loaded fleet data from database');
      }

      dbPool = pool;
      lastDbError = null;
    } catch (error) {
      lastDbError = safeDbError(error);
      console.warn('Database connection failed, falling back to file/memory:', lastDbError);
      if (pool) {
        await pool.end().catch(() => undefined);
      }
      dbPool = null;
    } finally {
      dbInitInFlight = null;
    }
  })();

  await dbInitInFlight;
}

async function pollDatabase(): Promise<void> {
  if (!dbPool) {
    if (RAW_DB_URL) {
      await initDatabase();
      if (dbPool) {
        broadcastUpdate();
      }
    }
    if (!dbPool) return;
  }

  try {
    const row = await readCurrentFleet(dbPool);

    if (row) {
      const { payload, updated_at } = row;

      if (!lastDbUpdatedAt || updated_at > lastDbUpdatedAt) {
        lastDbUpdatedAt = updated_at;
        fleetData = normalizeFleet(payload);
        fleetData.timestamp = updated_at.toISOString();
        broadcastUpdate();
        console.log('Fleet data updated from database poll');
      }
    }
    lastDbError = null;
  } catch (error) {
    lastDbError = safeDbError(error);
    console.warn('Database poll failed:', lastDbError);
  }
}

async function saveToDatabase(data: FleetData): Promise<void> {
  if (!dbPool) return;

  try {
    await dbPool.query(
      `INSERT INTO fleet_state (id, payload, updated_at)
       VALUES ('current', $1::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`,
      [JSON.stringify(data)]
    );
    lastDbUpdatedAt = new Date();
  } catch (error) {
    lastDbError = safeDbError(error);
    console.warn('Database save failed:', lastDbError);
  }
}

function ensureDataDir(): boolean {
  if (IS_PRODUCTION) return false;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    return true;
  } catch {
    return false;
  }
}

function loadFleetData(): FleetData {
  if (!IS_PRODUCTION) {
    try {
      if (fs.existsSync(LIVE_FLEET_PATH)) {
        const data = fs.readFileSync(LIVE_FLEET_PATH, 'utf-8');
        return JSON.parse(data);
      }
    } catch (error) {
      console.warn('Could not load live fleet data, using example');
    }
  }
  try {
    const data = fs.readFileSync(EXAMPLE_FLEET_PATH, 'utf-8');
    return JSON.parse(data);
  } catch {
    return { timestamp: new Date().toISOString(), agents: [] };
  }
}

function saveFleetData(data: FleetData): void {
  if (!IS_PRODUCTION && ensureDataDir()) {
    try {
      fs.writeFileSync(LIVE_FLEET_PATH, JSON.stringify(data, null, 2));
    } catch (error) {
      console.warn('Could not persist fleet data to disk');
    }
  }
}

let fleetData = loadFleetData();
const sseClients: Set<http.ServerResponse> = new Set();
const streamHub = createStreamHub(fleetData);

function broadcastUpdate(): void {
  const message = `data: ${JSON.stringify(fleetPayload())}\n\n`;
  sseClients.forEach((client) => {
    client.write(message);
  });
  streamHub.publishFleet(fleetData);
}

function checkAuth(req: http.IncomingMessage): boolean {
  if (!FLEET_SYNC_TOKEN) return false;
  const auth = req.headers.authorization;
  if (!auth) return false;
  const [type, token] = auth.split(' ');
  return type === 'Bearer' && token === FLEET_SYNC_TOKEN;
}

async function canPatchAgent(req: http.IncomingMessage): Promise<boolean> {
  if (checkAuth(req)) return true;
  const identity = await getIdentity(req);
  return identity.verified;
}

function jsonError(
  res: http.ServerResponse,
  status: number,
  corsHeaders: Record<string, string>,
  error: string
): void {
  res.writeHead(status, { ...corsHeaders, 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error }));
}

function parsePosition(value: unknown): [number, number, number] | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const coords = value.map((entry) => (typeof entry === 'number' ? entry : Number.NaN));
  if (!coords.every((entry) => Number.isFinite(entry) && Math.abs(entry) <= POSITION_BOUND)) {
    return null;
  }
  return [coords[0], coords[1], coords[2]];
}

function parseMii(value: unknown, current?: MiiAppearance): MiiAppearance | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (!MII_FIELDS.has(key)) return null;
  }

  const next: MiiAppearance = { ...(current ?? DEFAULT_MII) };

  if (input.skinColor !== undefined) {
    if (typeof input.skinColor !== 'string' || !HEX_COLOR_RE.test(input.skinColor)) return null;
    next.skinColor = input.skinColor;
  }
  if (input.shirtColor !== undefined) {
    if (typeof input.shirtColor !== 'string' || !HEX_COLOR_RE.test(input.shirtColor)) return null;
    next.shirtColor = input.shirtColor;
  }
  if (input.hairColor !== undefined) {
    if (typeof input.hairColor !== 'string' || !HEX_COLOR_RE.test(input.hairColor)) return null;
    next.hairColor = input.hairColor;
  }
  if (input.hairStyle !== undefined) {
    if (typeof input.hairStyle !== 'string' || !HAIR_STYLES.has(input.hairStyle)) return null;
    next.hairStyle = input.hairStyle as MiiAppearance['hairStyle'];
  }
  if (input.accessory !== undefined) {
    if (typeof input.accessory !== 'string' || !ACCESSORIES.has(input.accessory)) return null;
    next.accessory = input.accessory as MiiAppearance['accessory'];
  }
  if (input.expression !== undefined) {
    if (typeof input.expression !== 'string' || !EXPRESSIONS.has(input.expression)) return null;
    next.expression = input.expression as MiiAppearance['expression'];
  }

  return next;
}

function applyAgentPatch(agent: BotAgent, updates: unknown): string | null {
  if (typeof updates !== 'object' || updates === null || Array.isArray(updates)) {
    return 'Body must be a JSON object';
  }

  const input = updates as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.length === 0) return 'No updatable fields provided';
  for (const key of keys) {
    if (!PATCH_FIELDS.has(key)) return `Unknown field: ${key}`;
  }

  let nextBio: string | undefined;
  let nextPosition: [number, number, number] | undefined;
  let nextStatus: BotAgent['status'] | undefined;
  let nextMii: MiiAppearance | undefined;

  if (input.bio !== undefined) {
    if (typeof agent.bio === 'object' && agent.bio !== null) {
      return 'structured bio can only grow through the exploit endpoint';
    }
    if (typeof input.bio !== 'string' || input.bio.length > MAX_BIO_LENGTH) {
      return 'bio must be a string of at most 500 characters';
    }
    nextBio = input.bio;
  }

  if (input.position !== undefined) {
    const position = parsePosition(input.position);
    if (!position) return 'position must be three finite numbers within bounds';
    nextPosition = position;
  }

  if (input.status !== undefined) {
    if (typeof input.status !== 'string' || !STATUSES.has(input.status)) {
      return 'status must be one of active, idle, blocked, offline, archived';
    }
    nextStatus = input.status as BotAgent['status'];
  }

  if (input.mii !== undefined) {
    const mii = parseMii(input.mii, agent.mii);
    if (!mii) return 'mii must use allowed enums and #RRGGBB colors';
    nextMii = mii;
  }

  if (nextBio !== undefined) agent.bio = nextBio;
  if (nextPosition !== undefined) agent.position = nextPosition;
  if (nextStatus !== undefined) agent.status = nextStatus;
  if (nextMii !== undefined) agent.mii = nextMii;

  return null;
}

function decodeRequestPath(rawPath: string): string | null {
  let current = rawPath;
  for (let i = 0; i < 5; i++) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      return null;
    }
    if (decoded === current) return current;
    current = decoded;
  }
  return null;
}

function isInsideRoot(root: string, candidate: string): boolean {
  const resolvedRoot = path.resolve(root);
  const resolvedCandidate = path.resolve(candidate);
  return resolvedCandidate === resolvedRoot || resolvedCandidate.startsWith(resolvedRoot + path.sep);
}

function resolveSafeDistPath(rawPathname: string): string | null {
  const decoded = decodeRequestPath(rawPathname);
  if (decoded === null) return null;
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  if (!decoded.startsWith('/') || decoded.startsWith('//') || decoded.includes('//')) return null;

  const segments = decoded.split('/');
  if (segments.some((segment) => segment === '..' || segment === '.')) return null;

  const distRoot = path.resolve(DIST_DIR);
  const relative = decoded.replace(/^\/+/, '');
  if (relative !== '' && path.isAbsolute(relative)) return null;

  const resolved = path.resolve(distRoot, relative);
  if (!isInsideRoot(distRoot, resolved)) return null;

  if (!fs.existsSync(resolved)) return resolved;

  try {
    const realRoot = fs.realpathSync(distRoot);
    const realTarget = fs.realpathSync(resolved);
    if (!isInsideRoot(realRoot, realTarget)) return null;
    return realTarget;
  } catch {
    return null;
  }
}

function getMimeType(filepath: string): string {
  const ext = path.extname(filepath).toLowerCase();
  const mimeTypes: Record<string, string> = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
  };
  return mimeTypes[ext] || 'application/octet-stream';
}

function serveStaticFile(res: http.ServerResponse, filepath: string): void {
  if (!fs.existsSync(filepath)) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  const stat = fs.statSync(filepath);
  const mimeType = getMimeType(filepath);
  const ext = path.extname(filepath).toLowerCase();
  const isHashedAsset = filepath.includes('/assets/') && /\.[a-f0-9]{8}\./i.test(path.basename(filepath));

  let cacheHeaders: Record<string, string>;
  if (ext === '.html' || (!isHashedAsset && !mimeType.startsWith('model/'))) {
    cacheHeaders = {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    };
  } else if (isHashedAsset) {
    cacheHeaders = {
      'Cache-Control': 'public, max-age=31536000, immutable',
    };
  } else {
    cacheHeaders = {
      'Cache-Control': 'no-cache',
    };
  }

  res.writeHead(200, {
    'Content-Type': mimeType,
    'Content-Length': stat.size,
    ...cacheHeaders,
  });

  fs.createReadStream(filepath).pipe(res);
}

function collectBody(req: http.IncomingMessage, maxSize: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;

    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxSize) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const corsHeaders: Record<string, string> = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`);

  if (url.pathname === '/api/carte/enigmes' && req.method === 'GET') {
    if (!(await canPatchAgent(req))) {
      jsonError(res, 401, corsHeaders, 'Unauthorized');
      return;
    }
    const identity = await getIdentity(req);
    const userId = identity.verified ? identity.sub : 'token';
    const catalog = await publicCatalog(userId);
    res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(catalog));
    return;
  }

  if (url.pathname === '/api/carte/progress' && req.method === 'GET') {
    if (!(await canPatchAgent(req))) {
      jsonError(res, 401, corsHeaders, 'Unauthorized');
      return;
    }
    const identity = await getIdentity(req);
    const userId = identity.verified ? identity.sub : 'token';
    const solved = await readProgress(userId);
    res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ solved }));
    return;
  }

  if ((url.pathname === '/api/carte/verifier' || url.pathname === '/api/carte/solve') && req.method === 'POST') {
    if (!(await canPatchAgent(req))) {
      jsonError(res, 401, corsHeaders, 'Unauthorized');
      return;
    }
    let body: { id?: string; reponse?: string; answer?: string } = {};
    try {
      body = JSON.parse((await collectBody(req, 4 * 1024)).toString('utf8') || '{}');
    } catch {
      jsonError(res, 400, corsHeaders, 'Invalid answer');
      return;
    }
    const identity = await getIdentity(req);
    const userId = identity.verified ? identity.sub : 'token';
    if (!allowAttempt(userId)) {
      res.writeHead(429, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: false }));
      return;
    }
    const answer = url.pathname === '/api/carte/verifier' ? body.reponse : (body.reponse ?? body.answer);
    const result = await verifyAnswer(userId, String(body.id || ''), String(answer || ''));
    res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: result.ok === true }));
    return;
  }

  if (url.pathname === '/api/gare/board') {
    let body: unknown = {};
    if (req.method === 'POST') {
      try {
        const raw = await collectBody(req, 16 * 1024);
        body = JSON.parse(raw.toString('utf8') || '{}');
      } catch {
        jsonError(res, 400, corsHeaders, 'Invalid board');
        return;
      }
    }
    const result = await handleGareBoardRequest({
      method: req.method || 'GET',
      tokenOk: checkAuth(req),
      body,
    });
    res.writeHead(result.status, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(result.body));
    return;
  }

  if (url.pathname.startsWith('/api/console/')) {
    const viewerOk = await canPatchAgent(req);
    const tokenOk = checkAuth(req);
    let body: { botId?: string; text?: string } | null = null;
    if (req.method === 'POST') {
      try {
        const raw = await collectBody(req, 8 * 1024);
        body = JSON.parse(raw.toString('utf8') || '{}');
      } catch {
        jsonError(res, 400, corsHeaders, 'Invalid message');
        return;
      }
    }
    const query: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
      query[key] = value;
    });
    const result = await handleConsoleRequest({
      method: req.method || 'GET',
      pathname: url.pathname,
      query,
      body,
      viewerOk,
      tokenOk,
      stations: fleetData.agents.map((agent) => ({ id: agent.id, label: agent.label })),
      rateKey: req.socket.remoteAddress || 'local',
    });
    if (!result) {
      jsonError(res, 404, corsHeaders, 'Not found');
      return;
    }
    res.writeHead(result.status, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(result.body));
    return;
  }

  if (url.pathname === '/api/assets' && req.method === 'GET') {
    res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ assets: listAssets() }));
    return;
  }

  if (url.pathname === '/api/assets' && req.method !== 'GET' && req.method !== 'OPTIONS') {
    jsonError(res, 405, corsHeaders, 'Method not allowed');
    return;
  }

  const assetFileMatch = url.pathname.match(/^\/api\/assets\/([^/]+)$/);
  if (assetFileMatch && req.method === 'GET') {
    const filePath = resolveAssetFile(assetFileMatch[1]);
    if (!filePath) {
      jsonError(res, 404, corsHeaders, 'Not found');
      return;
    }
    serveStaticFile(res, filePath);
    return;
  }

  if (assetFileMatch && req.method !== 'GET' && req.method !== 'OPTIONS') {
    jsonError(res, 405, corsHeaders, 'Method not allowed');
    return;
  }

  if (url.pathname === '/api/health' && req.method === 'GET') {
    res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(
      JSON.stringify({
        dbConnected: Boolean(dbPool),
        source: fleetSource(),
        agentCount: fleetData.agents.length,
        archivedCount: fleetData.agents.filter((agent) => agent.status === 'archived').length,
        crewCount: Array.isArray(fleetData.crew) ? fleetData.crew.length : 0,
        dbError: lastDbError,
      })
    );
    return;
  }

  if (url.pathname === '/api/fleet' && req.method === 'GET') {
    res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(fleetPayload()));
    return;
  }

  if (url.pathname === '/api/fourmiliere/public' && req.method === 'GET') {
    if (!publicFourmiliereEnabled()) {
      res.writeHead(404, { ...corsHeaders, 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    const payload = await publicFourmilierePayload();
    res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' });
    res.end(JSON.stringify(payload));
    return;
  }

  if (url.pathname === '/api/flotte/etat' && req.method === 'GET') {
    if (!(await canPatchAgent(req))) {
      jsonError(res, 401, corsHeaders, 'Unauthorized');
      return;
    }
    const source = process.env.FLOTTE_ETAT_URL || '';
    if (!source) {
      const live = await readFourmiliereEtat();
      if (!live) {
        res.writeHead(204, { ...corsHeaders, 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(live));
      return;
    }
    try {
      const upstream = await fetch(source, { cache: 'no-store' });
      const body = await upstream.text();
      res.writeHead(upstream.ok ? 200 : 502, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      if (!upstream.ok) {
        res.end(JSON.stringify({ error: 'QG unavailable' }));
        return;
      }
      const published = publicPayload(JSON.parse(body));
      res.end(JSON.stringify(published ?? JSON.parse(body)));
    } catch {
      res.writeHead(502, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'QG unavailable' }));
    }
    return;
  }

  if (url.pathname === '/api/fleet/snapshot' && req.method === 'GET') {
    writeSnapshotResponse(res, streamHub.snapshot(), corsHeaders);
    return;
  }

  if (url.pathname === '/api/fleet/snapshot' && req.method !== 'GET' && req.method !== 'OPTIONS') {
    jsonError(res, 405, corsHeaders, 'Method not allowed');
    return;
  }

  if (url.pathname === '/api/fleet/stream' && req.method === 'GET') {
    if (url.searchParams.get('mode') === 'delta') {
      streamHub.addClient(req, res, corsHeaders);
      return;
    }

    res.writeHead(200, {
      ...corsHeaders,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    sseClients.add(res);
    res.write(`data: ${JSON.stringify(fleetPayload())}\n\n`);

    req.on('close', () => {
      sseClients.delete(res);
    });
    return;
  }

  if (url.pathname === '/api/fleet' && req.method === 'POST') {
    if (!checkAuth(req)) {
      res.writeHead(401, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }

    try {
      const body = await collectBody(req, 1024 * 1024);
      const newData: FleetData = JSON.parse(body.toString('utf-8'));

      if (!Array.isArray(newData.agents)) {
        throw new Error('Invalid fleet data: agents must be an array');
      }

      newData.timestamp = new Date().toISOString();
      fleetData = normalizeFleet(newData);
      saveFleetData(fleetData);
      await saveToDatabase(fleetData);
      broadcastUpdate();

      res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, agentCount: fleetData.agents.length }));
    } catch (error) {
      res.writeHead(400, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: (error as Error).message }));
    }
    return;
  }

  if (url.pathname === '/api/fleet/dispatch' && req.method === 'POST') {
    if (!checkAuth(req)) {
      res.writeHead(401, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }

    try {
      const body = await collectBody(req, 10 * 1024);
      const { agentId, task } = JSON.parse(body.toString('utf-8'));

      const agent = fleetData.agents.find((a) => a.id === agentId);
      if (!agent) {
        res.writeHead(404, { ...corsHeaders, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Agent not found' }));
        return;
      }

      if (agent.status !== 'idle') {
        res.writeHead(400, { ...corsHeaders, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Agent is not idle' }));
        return;
      }

      agent.status = 'active';
      agent.currentTask = task;
      agent.lastThought = `Task assigned: ${task}`;
      agent.activity = 'Processing';
      fleetData.timestamp = new Date().toISOString();

      saveFleetData(fleetData);
      await saveToDatabase(fleetData);
      broadcastUpdate();

      res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify(agent));
    } catch (error) {
      res.writeHead(400, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: (error as Error).message }));
    }
    return;
  }

  const exploitMatch = url.pathname.match(/^\/api\/fleet\/agent\/([^/]+)\/exploit$/);
  if (exploitMatch && req.method === 'POST') {
    if (!checkAuth(req)) {
      jsonError(res, 401, corsHeaders, 'Unauthorized');
      return;
    }

    let agentId: string;
    try {
      agentId = decodeURIComponent(exploitMatch[1]);
    } catch {
      jsonError(res, 400, corsHeaders, 'Invalid agent id');
      return;
    }

    if (!AGENT_ID_RE.test(agentId)) {
      jsonError(res, 400, corsHeaders, 'Invalid agent id');
      return;
    }

    const agent = fleetData.agents.find((item) => item.id === agentId);
    if (!agent) {
      jsonError(res, 404, corsHeaders, 'Agent not found');
      return;
    }

    try {
      const body = await collectBody(req, MAX_PATCH_BODY);
      let payload: unknown;
      try {
        payload = JSON.parse(body.toString('utf-8'));
      } catch {
        jsonError(res, 400, corsHeaders, 'Invalid JSON');
        return;
      }
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        jsonError(res, 400, corsHeaders, 'Body must be a JSON object');
        return;
      }
      const input = payload as Record<string, unknown>;
      const keys = Object.keys(input);
      if (keys.some((key) => key !== 'date' && key !== 'tache') || keys.length !== 2) {
        jsonError(res, 400, corsHeaders, 'Body must contain only date and tache');
        return;
      }
      if (typeof input.date !== 'string' || !isValidExploitDate(input.date)) {
        jsonError(res, 400, corsHeaders, 'date must be YYYY-MM-DD');
        return;
      }
      if (typeof input.tache !== 'string' || !input.tache.trim() || input.tache.trim().length > MAX_EXPLOIT_TASK) {
        jsonError(res, 400, corsHeaders, 'tache must be a short non-empty string');
        return;
      }

      const result = appendExploit(agent, input.date, input.tache.trim());
      if (result === 'full') {
        jsonError(res, 400, corsHeaders, 'Exploit limit reached');
        return;
      }

      if (result === 'added') {
        fleetData.timestamp = new Date().toISOString();
        saveFleetData(fleetData);
        await saveToDatabase(fleetData);
        broadcastUpdate();
      }

      res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ appended: result === 'added', agent }));
    } catch (error) {
      const message = (error as Error).message;
      jsonError(res, 400, corsHeaders, message === 'Payload too large' ? 'Payload too large' : 'Invalid request');
    }
    return;
  }

  const agentPatchMatch = url.pathname.match(/^\/api\/fleet\/agent\/([^/]+)$/);
  if (agentPatchMatch && req.method === 'PATCH') {
    if (!(await canPatchAgent(req))) {
      jsonError(res, 401, corsHeaders, 'Unauthorized');
      return;
    }

    let agentId: string;
    try {
      agentId = decodeURIComponent(agentPatchMatch[1]);
    } catch {
      jsonError(res, 400, corsHeaders, 'Invalid agent id');
      return;
    }

    if (!AGENT_ID_RE.test(agentId)) {
      jsonError(res, 400, corsHeaders, 'Invalid agent id');
      return;
    }

    const agent = fleetData.agents.find((a) => a.id === agentId);
    if (!agent) {
      jsonError(res, 404, corsHeaders, 'Agent not found');
      return;
    }

    try {
      const body = await collectBody(req, MAX_PATCH_BODY);
      let updates: unknown;
      try {
        updates = JSON.parse(body.toString('utf-8'));
      } catch {
        jsonError(res, 400, corsHeaders, 'Invalid JSON');
        return;
      }

      const validationError = applyAgentPatch(agent, updates);
      if (validationError) {
        jsonError(res, 400, corsHeaders, validationError);
        return;
      }

      fleetData.timestamp = new Date().toISOString();
      saveFleetData(fleetData);
      await saveToDatabase(fleetData);
      broadcastUpdate();

      res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(agent));
    } catch (error) {
      const message = (error as Error).message;
      jsonError(res, 400, corsHeaders, message === 'Payload too large' ? 'Payload too large' : 'Invalid request');
    }
    return;
  }

  if (url.pathname === '/api/model/current.glb' && req.method === 'GET') {
    if (runtimeModelBuffer) {
      res.writeHead(200, {
        ...corsHeaders,
        'Content-Type': 'model/gltf-binary',
        'Content-Length': runtimeModelBuffer.length,
        'Cache-Control': 'no-cache',
      });
      res.end(runtimeModelBuffer);
      return;
    }

    if (!IS_PRODUCTION && fs.existsSync(LIVE_MODEL_PATH)) {
      serveStaticFile(res, LIVE_MODEL_PATH);
      return;
    }

    serveStaticFile(res, DEFAULT_MODEL_PATH);
    return;
  }

  if (url.pathname === '/api/model' && req.method === 'POST') {
    if (!checkAuth(req)) {
      res.writeHead(401, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }

    try {
      const body = await collectBody(req, MAX_MODEL_SIZE);
      runtimeModelBuffer = body;

      if (!IS_PRODUCTION && ensureDataDir()) {
        try {
          fs.writeFileSync(LIVE_MODEL_PATH, body);
        } catch {
          console.warn('Could not persist model to disk');
        }
      }

      res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, size: body.length }));
    } catch (error) {
      const message = (error as Error).message;
      const status = message === 'Payload too large' ? 413 : 400;
      res.writeHead(status, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: message }));
    }
    return;
  }

  {
    const rawPath = (req.url || '/').split('?')[0] || '/';
    if (rawPath === '/fourmiliere/public' || rawPath === '/fourmiliere/public/') {
      if (!publicFourmiliereEnabled()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Not found');
        return;
      }
      const html = readPublicBuiltHtml();
      if (!html) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
      });
      res.end(html);
      return;
    }
    if (isPublicFourmiliereAssetPath(rawPath)) {
      const filename = rawPath.slice('/assets/'.length);
      const assetPath = publicFourmiliereEnabled() ? publicBuiltAsset(filename) : null;
      if (!assetPath || !fs.existsSync(assetPath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': filename.endsWith('.map') ? 'application/json' : 'text/javascript; charset=utf-8',
        'Cache-Control': 'public, max-age=86400',
      });
      res.end(fs.readFileSync(assetPath));
      return;
    }
    if (isPublicFourmiliereDirectPath(rawPath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('Not found');
      return;
    }
  }

  if (fs.existsSync(DIST_DIR)) {
    const rawPath = (req.url || '/').split('?')[0] || '/';
    const safePath = resolveSafeDistPath(rawPath);
    if (safePath === null) {
      jsonError(res, 404, corsHeaders, 'Not found');
      return;
    }

    let filepath = safePath;
    if (fs.existsSync(filepath) && fs.statSync(filepath).isDirectory()) {
      const indexCandidate = resolveSafeDistPath(`${rawPath.replace(/\/+$/, '')}/index.html`);
      if (indexCandidate === null) {
        jsonError(res, 404, corsHeaders, 'Not found');
        return;
      }
      filepath = indexCandidate;
    }

    if (fs.existsSync(filepath) && fs.statSync(filepath).isFile()) {
      serveStaticFile(res, filepath);
      return;
    }

    if (rawPath === '/' || rawPath === '') {
      const indexPath = resolveSafeDistPath('/index.html');
      if (indexPath && fs.existsSync(indexPath) && fs.statSync(indexPath).isFile()) {
        serveStaticFile(res, indexPath);
        return;
      }
    }

    if (rawPath === '/gare' || rawPath === '/gare/') {
      const garePath = resolveSafeDistPath('/gare.html');
      if (garePath && fs.existsSync(garePath) && fs.statSync(garePath).isFile()) {
        serveStaticFile(res, garePath);
        return;
      }
    }

    if (rawPath === '/secours' || rawPath === '/secours/') {
      const secoursPath = resolveSafeDistPath('/secours.html');
      if (secoursPath && fs.existsSync(secoursPath) && fs.statSync(secoursPath).isFile()) {
        serveStaticFile(res, secoursPath);
        return;
      }
    }

    if (rawPath === '/fourmiliere' || rawPath === '/fourmiliere/') {
      const fourmilierePath = resolveSafeDistPath('/fourmiliere.html');
      if (fourmilierePath && fs.existsSync(fourmilierePath) && fs.statSync(fourmilierePath).isFile()) {
        serveStaticFile(res, fourmilierePath);
        return;
      }
    }

    if (rawPath === '/carte' || rawPath === '/carte/') {
      const cartePath = resolveSafeDistPath('/carte.html');
      if (cartePath && fs.existsSync(cartePath) && fs.statSync(cartePath).isFile()) {
        serveStaticFile(res, cartePath);
        return;
      }
    }

    if (rawPath === '/ecrans' || rawPath === '/ecrans/') {
      const indexPath = resolveSafeDistPath('/index.html');
      if (indexPath && fs.existsSync(indexPath) && fs.statSync(indexPath).isFile()) {
        serveStaticFile(res, indexPath);
        return;
      }
    }
  }

  res.writeHead(404, { ...corsHeaders, 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

async function main(): Promise<void> {
  await initDatabase();

  if (RAW_DB_URL) {
    setInterval(() => {
      void pollDatabase();
    }, DB_POLL_INTERVAL);
  }

  server.listen(PORT, () => {
    console.log(`Bureau 3D server running on http://localhost:${PORT}`);
    console.log(`Fleet API: GET/POST /api/fleet`);
    console.log(`Fleet SSE: GET /api/fleet/stream`);
    console.log(`Fleet stream snapshot: GET /api/fleet/snapshot`);
    console.log(`Fleet stream deltas: GET /api/fleet/stream?mode=delta`);
    console.log(`Health: GET /api/health`);
    console.log(`Model API: GET /api/model/current.glb, POST /api/model`);
    console.log(`Console: GET /api/console/stations, GET /api/console/thread, POST /api/console/send, POST /api/console/reply`);
    console.log(`Gare: GET/POST /api/gare/board`);
    console.log(`Database: ${dbPool ? 'connected' : 'not configured'}`);
    console.log(`Auth: Bearer ${FLEET_SYNC_TOKEN ? '[configured]' : '[not set]'}`);
  });
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (entry === fileURLToPath(import.meta.url)) {
  main().catch(console.error);
}

export { server, main };
