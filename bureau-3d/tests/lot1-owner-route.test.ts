import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';

process.env.NODE_ENV = 'production';
process.env.PORT = '0';
process.env.FLEET_SYNC_TOKEN = 'test-fleet-token';
process.env.FLEET_DB_URL = '';
process.env.DATABASE_URL = '';
delete process.env.CURSOR_APP_ID;
delete process.env.VERCEL;

const { main, server } = await import('../server/index.ts');

function baseUrl(): string {
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

describe('lot1 owner route', () => {
  beforeAll(async () => {
    await main();
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it('returns owner false in production when the request has no identifier', async () => {
    const previousApp = process.env.CURSOR_APP_ID;
    const previousVercel = process.env.VERCEL;
    delete process.env.CURSOR_APP_ID;
    delete process.env.VERCEL;
    try {
      const response = await fetch(`${baseUrl()}/api/owner`);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ owner: false });
    } finally {
      if (previousApp == null) delete process.env.CURSOR_APP_ID;
      else process.env.CURSOR_APP_ID = previousApp;
      if (previousVercel == null) delete process.env.VERCEL;
      else process.env.VERCEL = previousVercel;
    }
  });
});
