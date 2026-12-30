import fs from 'node:fs';
import path from 'node:path';

const ALLOWED = new Set(['.glb', '.blend']);

function assetsRoot(rawDir = process.env.ASSETS_DIR || '') {
  const trimmed = String(rawDir || '').trim();
  if (!trimmed) return null;
  try {
    const resolved = path.resolve(trimmed);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) return null;
    return fs.realpathSync(resolved);
  } catch {
    return null;
  }
}

function isInsideRoot(root, candidate) {
  const resolvedRoot = path.resolve(root);
  const resolvedCandidate = path.resolve(candidate);
  return resolvedCandidate === resolvedRoot || resolvedCandidate.startsWith(resolvedRoot + path.sep);
}

export function safeAssetName(rawName) {
  if (typeof rawName !== 'string') return null;
  let decoded = rawName;
  try {
    decoded = decodeURIComponent(rawName);
  } catch {
    return null;
  }
  if (!decoded || decoded.includes('\0') || decoded.includes('/') || decoded.includes('\\') || decoded.includes('..')) {
    return null;
  }
  const ext = path.extname(decoded).toLowerCase();
  if (!ALLOWED.has(ext)) return null;
  if (decoded !== path.basename(decoded)) return null;
  return decoded;
}

export function listAssets(rawDir) {
  const root = assetsRoot(rawDir);
  if (!root) return [];
  const entries = fs.readdirSync(root, { withFileTypes: true });
  const assets = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const name = safeAssetName(entry.name);
    if (!name) continue;
    const full = path.join(root, name);
    if (!isInsideRoot(root, full)) continue;
    const stat = fs.statSync(full);
    assets.push({
      name,
      size: stat.size,
      date: stat.mtime.toISOString(),
      type: path.extname(name).slice(1).toLowerCase(),
    });
  }
  assets.sort((a, b) => a.name.localeCompare(b.name));
  return assets;
}

export function resolveAssetFile(rawName, rawDir) {
  const root = assetsRoot(rawDir);
  const name = safeAssetName(rawName);
  if (!root || !name) return null;
  const candidate = path.resolve(root, name);
  if (!isInsideRoot(root, candidate)) return null;
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) return null;
  try {
    const real = fs.realpathSync(candidate);
    if (!isInsideRoot(root, real)) return null;
    return real;
  } catch {
    return null;
  }
}
