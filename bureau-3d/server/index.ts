import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;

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

const LOCAL_DATA_PATH = path.join(__dirname, '..', 'local-data', 'fleet.json');
const EXAMPLE_DATA_PATH = path.join(__dirname, '..', 'public', 'data', 'fleet.example.json');

function loadFleetData(): FleetData {
  try {
    if (fs.existsSync(LOCAL_DATA_PATH)) {
      const data = fs.readFileSync(LOCAL_DATA_PATH, 'utf-8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.warn('Could not load local fleet data, using example');
  }

  const data = fs.readFileSync(EXAMPLE_DATA_PATH, 'utf-8');
  return JSON.parse(data);
}

function saveFleetData(data: FleetData): void {
  const dir = path.dirname(LOCAL_DATA_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(LOCAL_DATA_PATH, JSON.stringify(data, null, 2));
}

let fleetData = loadFleetData();
const sseClients: Set<http.ServerResponse> = new Set();

function broadcastUpdate(): void {
  const message = `data: ${JSON.stringify(fleetData)}\n\n`;
  sseClients.forEach((client) => {
    client.write(message);
  });
}

if (fs.existsSync(LOCAL_DATA_PATH)) {
  fs.watch(path.dirname(LOCAL_DATA_PATH), (eventType, filename) => {
    if (filename === 'fleet.json' && eventType === 'change') {
      try {
        fleetData = loadFleetData();
        fleetData.timestamp = new Date().toISOString();
        broadcastUpdate();
        console.log('Fleet data updated from file');
      } catch {
        console.warn('Failed to reload fleet data');
      }
    }
  });
}

const server = http.createServer((req, res) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`);

  if (url.pathname === '/api/events' && req.method === 'GET') {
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

  if (url.pathname === '/api/fleet' && req.method === 'GET') {
    res.writeHead(200, {
      ...corsHeaders,
      'Content-Type': 'application/json',
    });
    res.end(JSON.stringify(fleetData));
    return;
  }

  if (url.pathname === '/api/dispatch' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });

    req.on('end', () => {
      try {
        const { agentId, task } = JSON.parse(body);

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
      } catch {
        res.writeHead(400, { ...corsHeaders, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid request body' }));
      }
    });
    return;
  }

  res.writeHead(404, { ...corsHeaders, 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, () => {
  console.log(`Fleet sync server running on http://localhost:${PORT}`);
  console.log(`SSE endpoint: http://localhost:${PORT}/api/events`);
  console.log(`Fleet data: http://localhost:${PORT}/api/fleet`);
  console.log(`Dispatch: POST http://localhost:${PORT}/api/dispatch`);
});
