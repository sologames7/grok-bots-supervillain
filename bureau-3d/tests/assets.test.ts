import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listAssets, resolveAssetFile, safeAssetName } from '../api/assets-store.js';

describe('asset listing', () => {
  it('returns an empty list when ASSETS_DIR is absent', () => {
    expect(listAssets('')).toEqual([]);
    expect(listAssets(undefined)).toEqual([]);
  });

  it('lists glb and blend files without absolute paths', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bureau-assets-'));
    writeFileSync(join(dir, 'deck.glb'), 'glb-bytes');
    writeFileSync(join(dir, 'hull.blend'), 'blend-bytes');
    writeFileSync(join(dir, 'notes.txt'), 'ignore');

    const assets = listAssets(dir);
    expect(assets.map((asset) => asset.name)).toEqual(['deck.glb', 'hull.blend']);
    expect(assets[0]).toMatchObject({ name: 'deck.glb', type: 'glb', size: 9 });
    expect(assets[1]).toMatchObject({ name: 'hull.blend', type: 'blend' });
    expect(JSON.stringify(assets)).not.toContain(dir);
    expect(assets.every((asset) => !asset.name.includes('/') && !asset.name.includes('\\'))).toBe(true);
  });

  it('rejects path traversal and names outside the assets folder', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bureau-assets-'));
    const outside = mkdtempSync(join(tmpdir(), 'bureau-outside-'));
    writeFileSync(join(dir, 'deck.glb'), 'glb-bytes');
    writeFileSync(join(outside, 'secret.glb'), 'secret');
    mkdirSync(join(dir, 'nested'));
    writeFileSync(join(dir, 'nested', 'hidden.glb'), 'hidden');
    symlinkSync(join(outside, 'secret.glb'), join(dir, 'link.glb'));

    expect(safeAssetName('../secret.glb')).toBeNull();
    expect(safeAssetName('..%2fsecret.glb')).toBeNull();
    expect(safeAssetName('/tmp/secret.glb')).toBeNull();
    expect(safeAssetName('nested/hidden.glb')).toBeNull();
    expect(resolveAssetFile('../secret.glb', dir)).toBeNull();
    expect(resolveAssetFile('..%2Fsecret.glb', dir)).toBeNull();
    expect(resolveAssetFile('link.glb', dir)).toBeNull();
    expect(resolveAssetFile('deck.glb', dir)).toContain('deck.glb');
  });
});
