import { describe, expect, it } from 'vitest';
import exemple from '../src/fourmiliere/exemple.json';
import { freshExample } from '../src/fourmiliere/example';
import {
  activeCount,
  antView,
  diffFil,
  genericVerb,
  parseFourmiliere,
  syncPaused,
  visibleBots,
} from '../src/fourmiliere/model';
import { PROTECTED_NAMES } from '../api/protected-names.js';
import { publicPayload, readFourmiliereEtat } from '../api/fourmiliere-store.js';

describe('fourmiliere', () => {
  it('sorts working bots first and hides group rows', () => {
    const etat = parseFourmiliere(exemple, true);
    expect(etat).not.toBeNull();
    const visible = visibleBots(etat!.bots, false);
    expect(visible.every((bot) => !bot.groupe)).toBe(true);
    expect(visible[0]?.status).toBe('working');
    expect(visible.at(-1)?.status).toBe('idle');
    expect(activeCount(etat!.bots)).toBe(3);
  });

  it('keeps only a short generic verb and drops task-like text', () => {
    expect(genericVerb('écrit')).toBe('écrit');
    expect(genericVerb('relit le dossier secret du client')).toBeUndefined();
  });

  it('keeps protected working bots grey, uncounted, unsorted by status, and out of the feed', () => {
    const payload = {
      generated_at: '2026-01-01T12:00:00Z',
      bots: [
        { id: 'bot-01', name: 'Bot 01', pole: 'Création', status: 'idle', updated_at: '2026-01-01T11:50:00Z' },
        { id: 'prot-a', name: PROTECTED_NAMES[0], pole: 'Vision', status: 'working', verbe: 'écrit', updated_at: '2026-01-01T11:59:00Z' },
        { id: 'prot-b', name: 'aizawa prof', pole: 'Vision', status: 'working', verbe: 'relit', updated_at: '2026-01-01T11:58:00Z' },
      ],
    };
    const etat = parseFourmiliere(payload, false)!;
    const protectedBots = etat.bots.filter((bot) => bot.nomSeul);
    expect(protectedBots).toHaveLength(2);
    for (const bot of protectedBots) {
      const view = antView(bot);
      expect(view.className).toBe('ant still');
      expect(view.className).not.toMatch(/working|idle/);
      expect(view.color).toBe('#8d8174');
      expect(bot.verbe).toBeUndefined();
    }
    expect(activeCount(etat.bots)).toBe(0);
    const order = visibleBots(etat.bots, false).map((bot) => bot.id);
    expect(order.at(-1)).toBe('prot-b');
    expect(order.at(-2)).toBe('prot-a');
    const before = parseFourmiliere({
      ...payload,
      bots: payload.bots.map((bot) => ({ ...bot, status: 'idle', verbe: undefined })),
    }, false)!;
    const lines = diffFil(before, etat, new Date('2026-01-01T12:00:00Z'));
    expect(lines.some((line) => PROTECTED_NAMES.some((name) => line.text.includes(name)) || line.text.includes('aizawa'))).toBe(false);
    const published = publicPayload(payload)!;
    for (const bot of published.bots) {
      if (bot.id === 'prot-a' || bot.id === 'prot-b') {
        expect(bot).not.toHaveProperty('status');
        expect(bot).not.toHaveProperty('verbe');
      }
    }
  });

  it('strips status on the fleet route for protected names', async () => {
    const previous = process.env.FLOTTE_ETAT_URL;
    process.env.FLOTTE_ETAT_URL = 'https://example.test/etat';
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({
      generated_at: new Date().toISOString(),
      bots: [
        { id: 'prot-a', name: PROTECTED_NAMES[0], status: 'working', verbe: 'écrit' },
        { id: 'bot-01', name: 'Bot 01', status: 'working', verbe: 'monte' },
      ],
    }), { status: 200 });
    try {
      const { default: handler } = await import('../api/flotte/etat.js');
      const chunks: string[] = [];
      const res = {
        statusCode: 0,
        setHeader() {},
        end(body?: string) { if (body) chunks.push(body); },
      };
      await handler({ method: 'GET', headers: {} }, res);
      const body = JSON.parse(chunks.join('')) as { bots: Array<Record<string, unknown>> };
      const hidden = body.bots.find((bot) => bot.id === 'prot-a');
      expect(hidden).not.toHaveProperty('status');
      expect(hidden).not.toHaveProperty('verbe');
      expect(body.bots.find((bot) => bot.id === 'bot-01')?.status).toBe('working');
    } finally {
      globalThis.fetch = originalFetch;
      if (previous == null) delete process.env.FLOTTE_ETAT_URL;
      else process.env.FLOTTE_ETAT_URL = previous;
    }
  });

  it('flags a sync older than three minutes and records generic state changes', () => {
    expect(syncPaused('2026-01-01T12:00:00Z', Date.parse('2026-01-01T12:04:00Z'))).toBe(true);
    expect(syncPaused('2026-01-01T12:00:00Z', Date.parse('2026-01-01T12:02:00Z'))).toBe(false);
    const before = parseFourmiliere(exemple, true)!;
    const after = parseFourmiliere({
      ...exemple,
      bots: exemple.bots.map((bot) => bot.id === 'bot-04' ? { ...bot, status: 'idle', verbe: undefined, updated_at: '2026-01-01T12:02:00Z' } : bot),
    }, true)!;
    const lines = diffFil(before, after, new Date('2026-01-01T12:02:00Z'));
    expect(lines).toEqual([{ at: expect.any(String), text: expect.stringContaining('Bot 04 en pause') }]);
    expect(lines[0]?.text).not.toMatch(/dossier|client|secret/i);
  });

  it('falls back when the live table is unreachable', async () => {
    expect(await readFourmiliereEtat()).toBeNull();
  });

  it('does not treat the example fallback as a paused sync', () => {
    const now = Date.parse('2027-01-01T12:00:00Z');
    const stale = parseFourmiliere(exemple, true)!;
    expect(syncPaused(stale.generated_at, now, true)).toBe(false);
    expect(syncPaused(stale.generated_at, now, false)).toBe(true);
    const fresh = freshExample(now);
    expect(now - Date.parse(fresh.generated_at)).toBe(0);
    expect(fresh.bots.every((bot) => now - Date.parse(bot.updated_at) < 10 * 60_000)).toBe(true);
    expect(syncPaused(fresh.generated_at, now, true)).toBe(false);
  });
});
