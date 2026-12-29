import fs from 'node:fs';
import path from 'node:path';
import { resolveAssetFile } from '../../assets-store.js';
import { sendJson } from '../../fleet-store.js';

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  const filePath = resolveAssetFile(req.query?.name || '');
  if (!filePath) {
    sendJson(res, 404, { error: 'Not found' });
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', ext === '.glb' ? 'model/gltf-binary' : 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(filePath).pipe(res);
}
