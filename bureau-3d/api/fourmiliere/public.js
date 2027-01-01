import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  publicFourmiliereEnabled,
  publicFourmiliereIds,
  publishStoredPublicSnapshot,
  sanitizePublicFourmiliere,
} from '../fourmiliere-public.js';
import { readPublicFourmiliereRow } from '../fourmiliere-store.js';

const examplePath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'fourmiliere', 'exemple.json');

function examplePayload(now = Date.now()) {
  const raw = JSON.parse(readFileSync(examplePath, 'utf8'));
  return sanitizePublicFourmiliere({ exemple: true, bots: raw.bots || [] }, now);
}

export async function publicFourmilierePayload(now = Date.now(), env = process.env, readRow = readPublicFourmiliereRow) {
  const ids = publicFourmiliereIds(env);
  const row = await readRow();
  const published = publishStoredPublicSnapshot(row, now, ids);
  if (published) return published;
  return examplePayload(now);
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
