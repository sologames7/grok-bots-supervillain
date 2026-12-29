import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const POLE_COLORS = new Set(['violet', 'blue', 'orange', 'cyan', 'red', 'yellow', 'green']);
const EXAMPLE_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data', 'fleet.example.json');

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

function safeDbError(error) {
  const message = error instanceof Error ? error.message : 'Database connection failed';
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted]');
}

function normalizeAgent(agent) {
  const used = agent?.tokenQuota?.used;
  const limit = agent?.tokenQuota?.limit;
  const status = ['active', 'idle', 'blocked', 'offline', 'archived'].includes(agent?.status) ? agent.status : 'offline';
  return {
    ...agent,
    label: agent?.label || agent?.id || '',
    zone: agent?.zone || '',
    origin: agent?.origin || '',
    activity: agent?.activity || '',
    currentTask: agent?.currentTask ?? null,
    lastThought: agent?.lastThought ?? null,
    status,
    tokenQuota: {
      used: Number.isFinite(used) ? used : 0,
      limit: Number.isFinite(limit) ? limit : 0,
    },
    pole: typeof agent?.pole === 'string' && agent.pole.trim() ? agent.pole.trim().slice(0, 48) : undefined,
    color: typeof agent?.color === 'string' && POLE_COLORS.has(agent.color) ? agent.color : undefined,
    about: typeof agent?.about === 'string' && agent.about.trim() ? agent.about.trim().slice(0, 400) : undefined,
    bio: normalizeBio(agent?.bio),
    cradle: agent?.cradle === true ? true : undefined,
    isNew: agent?.isNew === true ? true : undefined,
    createdAt: typeof agent?.createdAt === 'string' && agent.createdAt.trim() ? agent.createdAt.trim().slice(0, 40) : undefined,
  };
}

function normalizeBio(bio) {
  if (typeof bio === 'string') return bio;
  if (!bio || typeof bio !== 'object' || Array.isArray(bio)) return undefined;
  const base = Array.isArray(bio.base)
    ? bio.base.filter((line) => typeof line === 'string').map((line) => line.trim()).filter(Boolean).slice(0, 12)
    : [];
  const exploits = Array.isArray(bio.exploits)
    ? bio.exploits
        .filter((exploit) => exploit && typeof exploit.date === 'string' && typeof exploit.tache === 'string')
        .map((exploit) => ({ date: exploit.date, tache: exploit.tache.trim() }))
        .filter((exploit) => /^\d{4}-\d{2}-\d{2}$/.test(exploit.date) && exploit.tache)
        .slice(0, 200)
    : [];
  return { base, exploits };
}

function normalizeFleet(data, source) {
  const agents = Array.isArray(data?.agents) ? data.agents.map(normalizeAgent) : [];
  const crew = Array.isArray(data?.crew)
    ? data.crew
        .filter((member) => member && typeof member.id === 'string' && member.id)
        .map((member) => ({
          ...member,
          label: member.label || member.id,
          kind: 'human',
        }))
    : [];
  return { ...data, agents, crew, source };
}

function loadExample() {
  try {
    return JSON.parse(fs.readFileSync(EXAMPLE_PATH, 'utf-8'));
  } catch {
    return { timestamp: new Date().toISOString(), agents: [], crew: [] };
  }
}

async function readCurrentFleet(client) {
  const queries = [
    `SELECT payload, updated_at FROM fleet_state WHERE id = 'current'`,
    `SELECT payload, updated_at FROM grokbot.fleet_state WHERE id = 'current'`,
    `SELECT payload, updated_at FROM public.fleet_state WHERE id = 'current'`,
  ];
  let newest = null;
  for (const sql of queries) {
    try {
      const result = await client.query(sql);
      const row = result.rows[0];
      if (!row) continue;
      if (!newest || row.updated_at > newest.updated_at) newest = row;
    } catch {
      // A role may not see every schema.
    }
  }
  return newest;
}

function healthFromFleet(fleet, dbConnected, dbError) {
  return {
    dbConnected,
    source: fleet.source,
    agentCount: fleet.agents.length,
    archivedCount: fleet.agents.filter((agent) => agent.status === 'archived').length,
    crewCount: Array.isArray(fleet.crew) ? fleet.crew.length : 0,
    dbError,
  };
}

export async function loadPublishedFleet() {
  const rawUrl = process.env.FLEET_DB_URL || process.env.DATABASE_URL || '';
  if (!rawUrl) {
    const fleet = normalizeFleet(loadExample(), 'example');
    return {
      fleet,
      health: healthFromFleet(fleet, false, null),
    };
  }

  const client = new pg.Client({
    connectionString: sanitizeDbUrl(rawUrl),
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 10000,
  });

  try {
    await client.connect();
    const row = await readCurrentFleet(client);
    const fleet = normalizeFleet(row?.payload || loadExample(), row ? 'neon' : 'example');
    if (row?.updated_at) fleet.timestamp = new Date(row.updated_at).toISOString();
    return {
      fleet,
      health: healthFromFleet(fleet, true, null),
    };
  } catch (error) {
    const fleet = normalizeFleet(loadExample(), 'example');
    return {
      fleet,
      health: healthFromFleet(fleet, false, safeDbError(error)),
    };
  } finally {
    await client.end().catch(() => undefined);
  }
}

export function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
