import { describe, expect, it } from 'vitest';
import exemple from '../src/fourmiliere/exemple.json';
import {
  activeCount,
  diffFil,
  genericVerb,
  parseFourmiliere,
  syncPaused,
  visibleBots,
} from '../src/fourmiliere/model';
import { labelHash, publicPayload, readFourmiliereEtat } from '../api/fourmiliere-store.js';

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

  it('shows only the name and time for a name-only label', () => {
    const hash = labelHash('Bot 09');
    const etat = parseFourmiliere({
      generated_at: '2026-01-01T12:00:00Z',
      bots: [{ id: 'bot-09', name: 'Bot 09', pole: 'Vision', status: 'working', verbe: 'écrit', updated_at: '2026-01-01T11:59:00Z', nom_seul_hash: hash }],
    }, false, new Set([hash]));
    expect(etat?.bots[0]?.nomSeul).toBe(true);
    expect(etat?.bots[0]?.verbe).toBeUndefined();
    const published = publicPayload({
      bots: [{ id: 'bot-01', name: 'Bot 01', status: 'working', verbe: 'écrit', task: 'contenu' }],
    });
    expect(published?.bots).toEqual([
      expect.objectContaining({ id: 'bot-01', verbe: 'écrit', nom_seul: false }),
    ]);
    expect(JSON.stringify(published)).not.toContain('contenu');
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
});
