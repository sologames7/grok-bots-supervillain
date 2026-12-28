import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;
const FLEET_SYNC_TOKEN = process.env.FLEET_SYNC_TOKEN || '';
const MAX_MODEL_SIZE = 25 * 1024 * 1024; // 25 MB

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
}

interface FleetData {
  timestamp: string;
  agents: BotAgent[];
}

const DATA_DIR = path.join(__dirname, '..', 'data');
const LIVE_FLEET_PATH = path.join(DATA_DIR, 'fleet.live.json');
const LIVE_MODEL_PATH = path.join(DATA_DIR, 'current.glb');
const EXAMPLE_FLEET_PATH = path.join(__dirname, '..', 'public', 'data', 'fleet.example.json');
const DEFAULT_MODEL_PATH = path.join(__dirname, '..', 'public', 'models', 'hq-base.glb');
const DIST_DIR = path.join(__dirname, '..', 'dist');

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

let runtimeModelBuffer: Buffer | null = null;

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
  const message = `data: ${JSON.stringify(fleetData)}\n\n`;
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

  res.writeHead(200, {
    'Content-Type': mimeType,
    'Content-Length': stat.size,
    'Cache-Control': mimeType.startsWith('model/') ? 'no-cache' : 'public, max-age=31536000',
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
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`);

  // API: GET /api/fleet - return current fleet data
  if (url.pathname === '/api/fleet' && req.method === 'GET') {
    res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json' });
    res.end(JSON.stringify(fleetData));
    return;
  }

  // API: GET /api/fleet/stream - SSE endpoint
  if (url.pathname === '/api/fleet/stream' && req.method === 'GET') {
    res.writeHead(200, {
      ...corsHeaders,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    sseClients.add(res);
    res.write(`data: ${JSON.stringify(fleetData)}\n\n`);

    req.on('close', () => {
      sseClients.delete(res);
    });
    return;
  }

  // API: POST /api/fleet - update fleet data (requires auth)
  if (url.pathname === '/api/fleet' && req.method === 'POST') {
    if (!checkAuth(req)) {
      res.writeHead(401, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }

    try {
      const body = await collectBody(req, 1024 * 1024); // 1 MB max
      const newData: FleetData = JSON.parse(body.toString('utf-8'));

      if (!Array.isArray(newData.agents)) {
        throw new Error('Invalid fleet data: agents must be an array');
      }

      newData.timestamp = new Date().toISOString();
      fleetData = newData;
      saveFleetData(fleetData);
      broadcastUpdate();

      res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, agentCount: fleetData.agents.length }));
    } catch (error) {
      res.writeHead(400, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: (error as Error).message }));
    }
    return;
  }

  // API: POST /api/fleet/dispatch - dispatch task to agent (requires auth)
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
      broadcastUpdate();

      res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify(agent));
    } catch (error) {
      res.writeHead(400, { ...corsHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: (error as Error).message }));
    }
    return;
  }

  // API: GET /api/model/current.glb - serve runtime model or default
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

  // API: POST /api/model - upload runtime model (requires auth)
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

  // Serve static files from dist/ (production build)
  if (fs.existsSync(DIST_DIR)) {
    let filepath = path.join(DIST_DIR, url.pathname);

    if (fs.existsSync(filepath) && fs.statSync(filepath).isDirectory()) {
      filepath = path.join(filepath, 'index.html');
    }

    if (fs.existsSync(filepath) && fs.statSync(filepath).isFile()) {
      serveStaticFile(res, filepath);
      return;
    }

    // SPA fallback: serve index.html for non-API, non-file routes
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

server.listen(PORT, () => {
  console.log(`Bureau 3D server running on http://localhost:${PORT}`);
  console.log(`Fleet API: GET/POST /api/fleet`);
  console.log(`Fleet SSE: GET /api/fleet/stream`);
  console.log(`Model API: GET /api/model/current.glb, POST /api/model`);
  console.log(`Auth required for POST endpoints: Bearer ${FLEET_SYNC_TOKEN ? '[configured]' : '[not set]'}`);
});
