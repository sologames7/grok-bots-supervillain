import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { parisCalendarDate } from '../api/fourmiliere-public.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function publicAssetName(): string {
  const assets = readdirSync(path.join(root, 'gated', 'built', 'assets'));
  const name = assets.find((entry) => /^fourmilierePublic-.*\.js$/.test(entry));
  if (!name) throw new Error('public anthill asset missing from gated build');
  return name;
}

process.env.NODE_ENV = 'production';
process.env.PORT = '0';
process.env.FLEET_SYNC_TOKEN = 'test-fleet-token';
process.env.FLEET_DB_URL = '';
process.env.DATABASE_URL = '';
delete process.env.FOURMILIERE_PUBLIC;
delete process.env.FOURMILIERE_PUBLIC_IDS;

const { main, server } = await import('../server/index.ts');

function baseUrl(): string {
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

describe('fourmiliere public route', () => {
  beforeAll(async () => {
    await main();
  });

  afterAll(async () => {
    delete process.env.FOURMILIERE_PUBLIC;
    delete process.env.FOURMILIERE_PUBLIC_IDS;
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it('returns 404 while the public flag is off', async () => {
    delete process.env.FOURMILIERE_PUBLIC;
    const page = await fetch(`${baseUrl()}/fourmiliere/public`);
    const api = await fetch(`${baseUrl()}/api/fourmiliere/public`);
    const html = await fetch(`${baseUrl()}/fourmiliere-public.html`);
    const gatedHtml = await fetch(`${baseUrl()}/gated/fourmiliere-public.html`);
    const asset = await fetch(`${baseUrl()}/assets/${publicAssetName()}`);
    const source = await fetch(`${baseUrl()}/src/fourmiliere/public.ts`);
    expect(page.status).toBe(404);
    expect(api.status).toBe(404);
    expect(html.status).toBe(404);
    expect(gatedHtml.status).toBe(404);
    expect(asset.status).toBe(404);
    expect(source.status).toBe(404);
  });

  it('serves only EXEMPLE data when the allowlist is empty', async () => {
    process.env.FOURMILIERE_PUBLIC = '1';
    delete process.env.FOURMILIERE_PUBLIC_IDS;
    const page = await fetch(`${baseUrl()}/fourmiliere/public`);
    const api = await fetch(`${baseUrl()}/api/fourmiliere/public`);
    expect(page.status).toBe(200);
    expect(api.status).toBe(200);
    const direct = await fetch(`${baseUrl()}/fourmiliere-public.html`);
    const asset = await fetch(`${baseUrl()}/assets/${publicAssetName()}`);
    expect(direct.status).toBe(404);
    expect(asset.status).toBe(200);
    expect(api.headers.get('cache-control')).toBe('public, max-age=86400');
    const body = await api.json() as {
      exemple: boolean;
      date_instantane: string;
      bots: Array<Record<string, unknown>>;
    };
    expect(body.exemple).toBe(true);
    expect(body.date_instantane).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.date_instantane < parisCalendarDate()).toBe(true);
    expect(body.bots.length).toBeGreaterThan(0);
    for (const bot of body.bots) {
      expect(Object.keys(bot).sort()).toEqual(['actif_aujourdhui', 'nom', 'pole']);
      expect(typeof bot.actif_aujourdhui).toBe('boolean');
    }
    const raw = JSON.stringify(body);
    expect(raw).not.toContain('depuis');
    expect(raw).not.toContain('updated_at');
    expect(raw).not.toContain('agent_id');
    expect(raw).not.toContain('"id"');
    expect(raw).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
    expect(body.bots.some((bot) => bot.nom === 'Bot 01')).toBe(true);
    const again = await fetch(`${baseUrl()}/api/fourmiliere/public`);
    expect(await again.json()).toEqual(body);
  });
});
