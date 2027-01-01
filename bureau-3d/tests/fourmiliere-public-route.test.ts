import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';

process.env.NODE_ENV = 'production';
process.env.PORT = '0';
process.env.FLEET_SYNC_TOKEN = 'test-fleet-token';
process.env.FLEET_DB_URL = '';
process.env.DATABASE_URL = '';
delete process.env.FOURMILIERE_PUBLIC;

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
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it('returns 404 while the public flag is off', async () => {
    delete process.env.FOURMILIERE_PUBLIC;
    const page = await fetch(`${baseUrl()}/fourmiliere/public`);
    const api = await fetch(`${baseUrl()}/api/fourmiliere/public`);
    expect(page.status).toBe(404);
    expect(api.status).toBe(404);
  });

  it('returns 200 while the public flag is on', async () => {
    process.env.FOURMILIERE_PUBLIC = '1';
    const page = await fetch(`${baseUrl()}/fourmiliere/public`);
    const api = await fetch(`${baseUrl()}/api/fourmiliere/public`);
    expect(page.status).toBe(200);
    expect(api.status).toBe(200);
    const body = await api.json() as { bots: Array<Record<string, unknown>> };
    expect(body.bots.length).toBeGreaterThan(0);
    for (const bot of body.bots) {
      expect(Object.keys(bot).sort()).toEqual(['depuis', 'etat', 'nom', 'pole']);
    }
    const raw = JSON.stringify(body);
    expect(raw).not.toContain('updated_at');
    expect(raw).not.toContain('"id"');
  });
});
