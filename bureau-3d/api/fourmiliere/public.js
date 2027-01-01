import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicFourmiliereEnabled, sanitizePublicFourmiliere } from '../fourmiliere-public.js';
import { readFourmiliereEtat } from '../fourmiliere-store.js';

const examplePath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'fourmiliere', 'exemple.json');

function exampleSnapshot(now = Date.now()) {
  const raw = JSON.parse(readFileSync(examplePath, 'utf8'));
  return {
    exemple: true,
    bots: (raw.bots || []).map((bot, index) => ({
      ...bot,
      updated_at: new Date(now - (index + 1) * 60_000).toISOString(),
    })),
  };
}

export async function publicFourmilierePayload(now = Date.now()) {
  const live = await readFourmiliereEtat();
  if (live) return sanitizePublicFourmiliere({ ...live, exemple: false }, now);
  return sanitizePublicFourmiliere(exampleSnapshot(now), now);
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
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}
