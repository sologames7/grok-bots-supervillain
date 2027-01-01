import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

function walk(dir: string, found: string[] = []): string[] {
  if (!existsSync(dir)) return found;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, found);
    else if (/fourmiliere-public|fourmilierePublic/i.test(full)) found.push(path.relative(dist, full));
  }
  return found;
}

describe('fourmiliere public build output', () => {
  it('keeps the public page and its own assets out of dist', () => {
    expect(existsSync(dist)).toBe(true);
    expect(existsSync(path.join(dist, 'fourmiliere-public.html'))).toBe(false);
    expect(walk(dist)).toEqual([]);
    expect(existsSync(path.join(root, 'gated', 'built', 'fourmiliere-public.html'))).toBe(true);
  });
});
