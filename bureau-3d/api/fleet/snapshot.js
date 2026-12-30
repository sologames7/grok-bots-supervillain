import { loadPublishedSnapshot } from '../fleet-stream-store.js';
import { sendJson } from '../fleet-store.js';

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  const snapshot = await loadPublishedSnapshot();
  sendJson(res, 200, snapshot);
}
