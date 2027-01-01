import { sendJson } from '../fleet-store.js';

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  const source = process.env.FLOTTE_ETAT_URL || '';
  if (!source) {
    res.statusCode = 204;
    res.setHeader('Cache-Control', 'no-store');
    res.end();
    return;
  }
  try {
    const upstream = await fetch(source, { cache: 'no-store' });
    const body = await upstream.text();
    res.statusCode = upstream.ok ? 200 : 502;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(upstream.ok ? body : JSON.stringify({ error: 'QG unavailable' }));
  } catch {
    sendJson(res, 502, { error: 'QG unavailable' });
  }
}
