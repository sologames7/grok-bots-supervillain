import { afterEach, describe, expect, it } from 'vitest';
import { handleGareBoardRequest, resetGareMemory } from '../api/gare-store.js';
import { mapBoardTone, shouldAlertPending, worstTone } from '../src/gare/status';

afterEach(() => {
  resetGareMemory();
});

describe('gare board status mapping', () => {
  it('maps fleet_state and stream statuses to the three board colours', () => {
    expect(mapBoardTone('active')).toBe('moving');
    expect(mapBoardTone('working')).toBe('moving');
    expect(mapBoardTone('idle')).toBe('waiting');
    expect(mapBoardTone('offline')).toBe('waiting');
    expect(mapBoardTone('blocked')).toBe('blocked');
    expect(mapBoardTone('waiting_owner')).toBe('blocked');
    expect(mapBoardTone('archived')).toBe('waiting');
    expect(worstTone(['moving', 'waiting', 'blocked'])).toBe('blocked');
    expect(worstTone(['moving', 'waiting'])).toBe('waiting');
  });
});

describe('gare pending alert', () => {
  it('alerts only when pending decisions rise', () => {
    expect(shouldAlertPending(null, 2)).toBe(false);
    expect(shouldAlertPending(0, 0)).toBe(false);
    expect(shouldAlertPending(0, 1)).toBe(true);
    expect(shouldAlertPending(1, 3)).toBe(true);
    expect(shouldAlertPending(3, 3)).toBe(false);
    expect(shouldAlertPending(3, 1)).toBe(false);
    expect(shouldAlertPending(1, 0)).toBe(false);
  });
});

describe('gare board store', () => {
  it('refuses a write without the bearer token and serves an empty board', async () => {
    const denied = await handleGareBoardRequest({
      method: 'POST',
      tokenOk: false,
      body: { pending_decisions: 1, consignes: [] },
    });
    expect(denied.status).toBe(401);

    const empty = await handleGareBoardRequest({ method: 'GET' });
    expect(empty.status).toBe(200);
    expect(empty.body).toMatchObject({
      moteur1_eur: null,
      usage_cost: null,
      pending_decisions: 0,
      consignes: [],
    });
  });

  it('stores one validated board blob', async () => {
    const saved = await handleGareBoardRequest({
      method: 'POST',
      tokenOk: true,
      body: {
        moteur1_eur: 12.5,
        usage_cost: 3.25,
        pending_decisions: 2,
        consignes: [{ text: 'Relire le lot exemple', bot: 'Bot_02', status: 'idle' }],
      },
    });
    expect(saved.status).toBe(200);
    const read = await handleGareBoardRequest({ method: 'GET' });
    expect(read.body).toMatchObject({
      moteur1_eur: 12.5,
      usage_cost: 3.25,
      pending_decisions: 2,
    });
  });
});
