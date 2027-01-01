import { publicFourmiliereEnabled } from '../fourmiliere-public.js';
import { readPublicBuiltHtml } from './public-files.js';

export default function handler(_req, res) {
  if (!publicFourmiliereEnabled()) {
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'no-store');
    res.end('Not found');
    return;
  }
  const html = readPublicBuiltHtml();
  if (!html) {
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'no-store');
    res.end('Not found');
    return;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.end(html);
}
