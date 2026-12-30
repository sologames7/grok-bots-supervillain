import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createRateLimiter,
  signBody,
  signatureHeader,
  stationEnvKey,
  validateBotId,
  validateText,
  webhookConfig,
} from '../api/console-store.js';

describe('console signing and validation', () => {
  it('signs the raw body with HMAC-SHA256', () => {
    const body = JSON.stringify({ botId: 'Bot_01', text: 'Hold the watch', sentAt: '2026-12-30T00:00:00.000Z' });
    const expected = createHmac('sha256', 'station-secret').update(body).digest('hex');
    expect(signBody('station-secret', body)).toBe(expected);
    expect(signatureHeader({})).toEqual({ name: 'X-Console-Signature', prefix: 'sha256=' });
    expect(signatureHeader({ CONSOLE_WEBHOOK_SIGNATURE_HEADER: 'X-Hook-Sign', CONSOLE_WEBHOOK_SIGNATURE_PREFIX: '' })).toEqual({
      name: 'X-Hook-Sign',
      prefix: '',
    });
  });

  it('accepts a station id and rejects empty or oversized text', () => {
    expect(validateBotId('Bot_01')).toBe(true);
    expect(validateBotId('../Bot_01')).toBe(false);
    expect(validateText('  Deck clear  ')).toBe('Deck clear');
    expect(validateText('')).toBeNull();
    expect(validateText('x'.repeat(4001))).toBeNull();
    expect(validateText('x'.repeat(4000))).toHaveLength(4000);
  });

  it('rate-limits a sender and treats a missing webhook as disconnected', () => {
    let now = 1_000;
    const allow = createRateLimiter({ limit: 2, windowMs: 1_000, now: () => now });
    expect(allow('viewer')).toBe(true);
    expect(allow('viewer')).toBe(true);
    expect(allow('viewer')).toBe(false);
    now = 2_100;
    expect(allow('viewer')).toBe(true);

    expect(stationEnvKey('Bot_01')).toBe('BOT_01');
    expect(webhookConfig('Bot_01', {}).connected).toBe(false);
    expect(webhookConfig('Bot_01', {
      CONSOLE_WEBHOOK_URL_BOT_01: 'http://127.0.0.1:3099/hook',
      CONSOLE_WEBHOOK_SECRET_BOT_01: 'station-secret',
    }).connected).toBe(true);
  });
});
