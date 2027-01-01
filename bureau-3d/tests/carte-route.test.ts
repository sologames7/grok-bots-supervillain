import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { hashAnswer, resetAttempts, setCatalogForTests } from '../api/carte-store.js';

process.env.NODE_ENV = 'production';
process.env.PORT = '0';
process.env.FLEET_SYNC_TOKEN = 'test-fleet-token';
process.env.FLEET_DB_URL = '';
process.env.DATABASE_URL = '';

const { main, server } = await import('../server/index.ts');

function baseUrl(): string {
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

const auth = { Authorization: 'Bearer test-fleet-token', 'Content-Type': 'application/json' };

describe('carte routes', () => {
  beforeAll(async () => {
    setCatalogForTests({
      exemple: false,
      final: { titre: 'Fin de test', enigme: 'Question finale de test', reponse_hash: hashAnswer('omega test') },
      merchants: [{
        id: 'm1',
        nom: 'Marchand test',
        enigme: 'Question de test',
        reponse_hash: hashAnswer('alpha test'),
        lieu: { x: 0, y: 3 },
      }],
    });
    await main();
  });

  afterAll(async () => {
    setCatalogForTests(null);
    resetAttempts();
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it('refuses a production check that has no identity header and no app id', async () => {
    const previous = process.env.CURSOR_APP_ID;
    delete process.env.CURSOR_APP_ID;
    try {
      const response = await fetch(`${baseUrl()}/api/carte/verifier`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'm1', reponse: 'alpha test' }),
      });
      expect(response.status).toBe(401);
    } finally {
      if (previous == null) delete process.env.CURSOR_APP_ID;
      else process.env.CURSOR_APP_ID = previous;
    }
  });

  it('returns the catalog without any hash', async () => {
    const response = await fetch(`${baseUrl()}/api/carte/enigmes`, { headers: auth });
    expect(response.status).toBe(200);
    const body = await response.json() as { merchants: Array<Record<string, unknown>>; final: Record<string, unknown> };
    const raw = JSON.stringify(body);
    expect(raw).not.toContain('reponse_hash');
    expect(raw).not.toContain('final_hash');
    expect(raw).not.toContain(hashAnswer('alpha test'));
    expect(body.merchants[0]).toMatchObject({ id: 'm1', nom: 'Marchand test', enigme: 'Question de test', resolu: false });
    expect(body.final.enigme).toBeUndefined();
  });

  it('verifies an answer on the server and returns only ok', async () => {
    const wrong = await fetch(`${baseUrl()}/api/carte/verifier`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ id: 'm1', reponse: 'non' }),
    });
    expect(await wrong.json()).toEqual({ ok: false });
    const right = await fetch(`${baseUrl()}/api/carte/verifier`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ id: 'm1', reponse: 'alpha test' }),
    });
    expect(await right.json()).toEqual({ ok: true });
    const catalog = await fetch(`${baseUrl()}/api/carte/enigmes`, { headers: auth });
    const body = await catalog.json() as { final: { enigme?: string; final_disponible?: boolean } };
    expect(body.final.final_disponible).toBe(true);
    expect(body.final.enigme).toBe('Question finale de test');
  });
});
