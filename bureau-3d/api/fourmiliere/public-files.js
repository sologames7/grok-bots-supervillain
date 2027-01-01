import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const publicSourceHtml = path.join(root, 'gated', 'fourmiliere-public.html');
export const publicBuiltDir = path.join(root, 'gated', 'built');
export const publicBuiltHtml = path.join(publicBuiltDir, 'fourmiliere-public.html');

export function publicBuiltAsset(filename) {
  if (!/^fourmilierePublic-[A-Za-z0-9_-]+\.js(\.map)?$/.test(filename)) return null;
  const resolved = path.join(publicBuiltDir, 'assets', filename);
  if (!resolved.startsWith(path.join(publicBuiltDir, 'assets') + path.sep)) return null;
  return resolved;
}

export function readPublicBuiltHtml() {
  if (!fs.existsSync(publicBuiltHtml)) return null;
  return fs.readFileSync(publicBuiltHtml);
}
