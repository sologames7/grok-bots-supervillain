import { listAssets } from './assets-store.js';
import { sendJson } from './fleet-store.js';

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  sendJson(res, 200, { assets: listAssets() });
}
