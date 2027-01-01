import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parisCalendarDate,
  publicFourmiliereEnabled,
  publicFourmiliereIds,
  publicSnapshotDate,
  sanitizePublicFourmiliere,
} from '../fourmiliere-public.js';
import { readFourmiliereEtat } from '../fourmiliere-store.js';

const examplePath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'fourmiliere', 'exemple.json');

/** One frozen public snapshot per Paris calendar day. */
let frozen = null;

export function resetPublicFourmiliereSnapshot() {
  frozen = null;
}

function exampleSnapshot(now = Date.now()) {
  const raw = JSON.parse(readFileSync(examplePath, 'utf8'));
  const day = publicSnapshotDate(now);
  return {
    exemple: true,
    bots: (raw.bots || []).map((bot) => ({
      ...bot,
      updated_at: `${day}T12:00:00Z`,
    })),
  };
}

async function buildPublicFourmilierePayload(now = Date.now(), env = process.env) {
  const ids = publicFourmiliereIds(env);
  if (ids.length === 0) {
    return sanitizePublicFourmiliere(exampleSnapshot(now), now, ids);
  }
  const live = await readFourmiliereEtat();
  if (live) return sanitizePublicFourmiliere({ ...live, exemple: false }, now, ids);
  return sanitizePublicFourmiliere(exampleSnapshot(now), now, ids);
}

export async function publicFourmilierePayload(now = Date.now(), env = process.env) {
  const day = parisCalendarDate(now);
  if (frozen && frozen.day === day) return frozen.payload;
  const payload = await buildPublicFourmilierePayload(now, env);
  if (payload.date_instantane >= day) {
    throw new Error('instantané public daté du jour courant');
  }
  frozen = { day, payload };
  return payload;
}

export default async function handler(req, res) {
  if (!publicFourmiliereEnabled()) {
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'no-store');
    res.end();
    return;
  }
  if (req.method && req.method !== 'GET') {
    res.statusCode = 405;
    res.end();
    return;
  }
  const payload = await publicFourmilierePayload();
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.end(JSON.stringify(payload));
}
