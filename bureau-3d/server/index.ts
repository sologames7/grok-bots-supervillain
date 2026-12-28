import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const { Pool } = pg;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;
const FLEET_SYNC_TOKEN = process.env.FLEET_SYNC_TOKEN || '';
const RAW_DB_URL = process.env.FLEET_DB_URL || process.env.DATABASE_URL || '';
const MAX_MODEL_SIZE = 25 * 1024 * 1024;
const DB_POLL_INTERVAL = 3000;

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
  status: 'active' | 'idle' | 'blocked' | 'offline';
  origin: string;
  activity: string;
  currentTask: string | null;
  lastThought: string | null;
  tokenQuota: { used: number; limit: number };
  bio?: string;
  position?: [number, number, number];
  mii?: MiiAppearance;
  usageShare?: number;
}

interface FleetData {
  timestamp: string;
  agents: BotAgent[];
  weeklyUsagePercent?: number;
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

function fleetPayload(): FleetData {
  return { ...fleetData, source: fleetSource() };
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

      console.log('Database connected and table ensured');

      const result = await pool.query<{ payload: FleetData; updated_at: Date }>(
        `SELECT payload, updated_at FROM fleet_state WHERE id = 'current'`
      );
      if (result.rows.length > 0) {
        fleetData = result.rows[0].payload;
        lastDbUpdatedAt = result.rows[0].updated_at;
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
    const result = await dbPool.query<{ payload: FleetData; updated_at: Date }>(
      `SELECT payload, updated_at FROM fleet_state WHERE id = 'current'`
    );

    if (result.rows.length > 0) {
      const { payload, updated_at } = result.rows[0];

      if (!lastDbUpdatedAt || updated_at > lastDbUpdatedAt) {
        lastDbUpdatedAt = updated_at;
        fleetData = payload;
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

function broadcastUpdate(): void {
  const message = `data: ${JSON.stringify(fleetPayload())}\n\n`;
  sseClients.forEach((client) => {
    client.write(message);
  });
}

function checkAuth(req: http.IncomingMessage): boolean {
  if (!FLEET_SYNC_TOKEN) return false;
  const auth = req.headers.authorization;
  if (!auth) return false;
  const [type, token] = auth.split(' ');
  return type === 'Bearer' && token === FLEET_SYNC_TOKEN;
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

  if (url.pathname === '/api/health' && req.method === 'GET') {
    res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(
      JSON.stringify({
        dbConnected: Boolean(dbPool),
        source: fleetSource(),
        agentCount: fleetData.agents.length,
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

  if (url.pathname === '/api/fleet/stream' && req.method === 'GET') {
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
      fleetData = newData;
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

  const agentPatchMatch = url.pathname.match(/^\/api\/fleet\/agent\/([^/]+)$/);
  if (agentPatchMatch && req.method === 'PATCH') {
    const agentId = decodeURIComponent(agentPatchMatch[1]);

    try {
      const body = await collectBody(req, 10 * 1024);
      const updates = JSON.parse(body.toString('utf-8'));

      const agent = fleetData.agents.find((a) => a.id === agentId);
      if (!agent) {
        res.writeHead(404, { ...corsHeaders, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Agent not found' }));
        return;
      }

      if (updates.bio !== undefined) {
        agent.bio = updates.bio;
      }
      if (updates.position !== undefined) {
        agent.position = updates.position;
      }
      if (updates.mii !== undefined) {
        agent.mii = { ...agent.mii, ...updates.mii };
      }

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

  if (fs.existsSync(DIST_DIR)) {
    let filepath = path.join(DIST_DIR, url.pathname);

    if (fs.existsSync(filepath) && fs.statSync(filepath).isDirectory()) {
      filepath = path.join(filepath, 'index.html');
    }

    if (fs.existsSync(filepath) && fs.statSync(filepath).isFile()) {
      serveStaticFile(res, filepath);
      return;
    }

    if (!url.pathname.startsWith('/api/')) {
      const indexPath = path.join(DIST_DIR, 'index.html');
      if (fs.existsSync(indexPath)) {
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
    console.log(`Health: GET /api/health`);
    console.log(`Model API: GET /api/model/current.glb, POST /api/model`);
    console.log(`Database: ${dbPool ? 'connected' : 'not configured'}`);
    console.log(`Auth: Bearer ${FLEET_SYNC_TOKEN ? '[configured]' : '[not set]'}`);
  });
}

main().catch(console.error);
