import { loadPublishedFleet } from '../fleet-store.js';
import { formatSse, snapshotFromFleet } from '../fleet-stream-store.js';

export default async function handler(req, res) {
  const { fleet } = await loadPublishedFleet();
  const url = new URL(req.url || '/', 'http://localhost');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  if (url.searchParams.get('mode') === 'delta') {
    const snapshot = snapshotFromFleet(fleet);
    res.end(`${formatSse('snapshot', snapshot)}${formatSse('heartbeat', { ts: snapshot.ts })}`);
    return;
  }

  res.end(`data: ${JSON.stringify(fleet)}\n\n`);
}
