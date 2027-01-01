import { sendJson } from '../fleet-store.js';
import { publicPayload, readFourmiliereEtat } from '../fourmiliere-store.js';
import { viewerOk } from '../console/auth.js';

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!(await viewerOk(req))) {
    sendJson(res, 401, { error: 'Unauthorized' });
    return;
  }
  const source = process.env.FLOTTE_ETAT_URL || '';
  if (!source) {
    const live = await readFourmiliereEtat();
    res.setHeader('Cache-Control', 'no-store');
    if (!live) {
      res.statusCode = 204;
      res.end();
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(live));
    return;
  }
  try {
    const upstream = await fetch(source, { cache: 'no-store' });
    const body = await upstream.text();
    res.statusCode = upstream.ok ? 200 : 502;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    if (!upstream.ok) {
      res.end(JSON.stringify({ error: 'QG unavailable' }));
      return;
    }
    const published = publicPayload(JSON.parse(body));
    res.end(JSON.stringify(published ?? JSON.parse(body)));
  } catch {
    sendJson(res, 502, { error: 'QG unavailable' });
  }
}
