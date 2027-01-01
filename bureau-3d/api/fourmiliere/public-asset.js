import fs from 'node:fs';
import { isPublicFourmiliereAssetPath, publicFourmiliereEnabled } from '../fourmiliere-public.js';
import { publicBuiltAsset } from './public-files.js';

export default function handler(req, res) {
  const url = new URL(String(req.url || ''), 'http://localhost');
  const filename = url.searchParams.get('file') || url.pathname.split('/').pop() || '';
  const assetPath = isPublicFourmiliereAssetPath(`/assets/${filename}`) ? publicBuiltAsset(filename) : null;
  if (!publicFourmiliereEnabled() || !assetPath || !fs.existsSync(assetPath)) {
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'no-store');
    res.end('Not found');
    return;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', filename.endsWith('.map') ? 'application/json' : 'text/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.end(fs.readFileSync(assetPath));
}
