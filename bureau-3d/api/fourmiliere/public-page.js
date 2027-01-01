import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicFourmiliereEnabled } from '../fourmiliere-public.js';

const htmlPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'fourmiliere-public.html');

export default function handler(_req, res) {
  if (!publicFourmiliereEnabled()) {
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'no-store');
    res.end('Not found');
    return;
  }
  if (!fs.existsSync(htmlPath)) {
    res.statusCode = 404;
    res.end('Not found');
    return;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.end(fs.readFileSync(htmlPath));
}
