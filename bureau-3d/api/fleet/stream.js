import { loadPublishedFleet } from '../fleet-store.js';

export default async function handler(_req, res) {
  const { fleet } = await loadPublishedFleet();
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.end(`data: ${JSON.stringify(fleet)}\n\n`);
}
