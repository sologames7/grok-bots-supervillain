import { afterEach, describe, expect, it } from 'vitest';
import { handleConsoleRequest } from '../api/console-handler.js';
import { createRateLimiter, resetConsoleMemory } from '../api/console-store.js';

const stations = [
  { id: 'Bot_01', label: 'Bot 01' },
  { id: 'Bot_02', label: 'Bot 02' },
];

afterEach(() => {
  resetConsoleMemory();
  delete process.env.CONSOLE_WEBHOOK_URL_BOT_01;
  delete process.env.CONSOLE_WEBHOOK_SECRET_BOT_01;
});

describe('console routes', () => {
  it('refuses send without the private-app viewer or token', async () => {
    const result = await handleConsoleRequest({
      method: 'POST',
      pathname: '/api/console/send',
      body: { botId: 'Bot_01', text: 'Hold the watch' },
      stations,
    });
    expect(result?.status).toBe(401);
  });

  it('rejects an oversized message and an unknown station', async () => {
    const tooLong = await handleConsoleRequest({
      method: 'POST',
      pathname: '/api/console/send',
      viewerOk: true,
      body: { botId: 'Bot_01', text: 'x'.repeat(4001) },
      stations,
    });
    expect(tooLong?.status).toBe(400);

    const missing = await handleConsoleRequest({
      method: 'POST',
      pathname: '/api/console/send',
      viewerOk: true,
      body: { botId: 'Bot_99', text: 'Hold the watch' },
      stations,
    });
    expect(missing?.status).toBe(404);
  });

  it('rate-limits send and records a mocked reply', async () => {
    process.env.CONSOLE_WEBHOOK_URL_BOT_01 = 'http://127.0.0.1:3099/hook';
    process.env.CONSOLE_WEBHOOK_SECRET_BOT_01 = 'station-secret';
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });

    const first = await handleConsoleRequest({
      method: 'POST',
      pathname: '/api/console/send',
      viewerOk: true,
      body: { botId: 'Bot_01', text: 'Hold the watch' },
      stations,
      limiter,
      relay: async () => ({ ok: true }),
    });
    expect(first?.status).toBe(200);

    const limited = await handleConsoleRequest({
      method: 'POST',
      pathname: '/api/console/send',
      viewerOk: true,
      body: { botId: 'Bot_01', text: 'Second call' },
      stations,
      limiter,
      relay: async () => ({ ok: true }),
    });
    expect(limited?.status).toBe(429);

    const refused = await handleConsoleRequest({
      method: 'POST',
      pathname: '/api/console/reply',
      body: { botId: 'Bot_01', text: 'Watch held' },
      stations,
    });
    expect(refused?.status).toBe(401);

    const reply = await handleConsoleRequest({
      method: 'POST',
      pathname: '/api/console/reply',
      tokenOk: true,
      body: { botId: 'Bot_01', text: 'Watch held' },
      stations,
    });
    expect(reply?.status).toBe(200);

    const thread = await handleConsoleRequest({
      method: 'GET',
      pathname: '/api/console/thread',
      query: { botId: 'Bot_01' },
      viewerOk: true,
      stations,
    });
    expect(thread?.status).toBe(200);
    expect(thread?.body.messages).toEqual([
      expect.objectContaining({ direction: 'out', text: 'Hold the watch' }),
      expect.objectContaining({ direction: 'in', text: 'Watch held' }),
    ]);
  });

  it('marks a station without a webhook as not connected', async () => {
    const result = await handleConsoleRequest({
      method: 'GET',
      pathname: '/api/console/stations',
      viewerOk: true,
      stations,
    });
    expect(result?.status).toBe(200);
    expect(result?.body.stations).toEqual([
      { id: 'Bot_01', label: 'Bot 01', connected: false },
      { id: 'Bot_02', label: 'Bot 02', connected: false },
    ]);
  });
});
