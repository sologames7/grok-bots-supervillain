import { describe, expect, it } from 'vitest';
import {
  PUBLIC_BOT_FIELDS,
  parisCalendarDate,
  publicSnapshotDate,
  sanitizePublicFourmiliere,
} from '../api/fourmiliere-public.js';
import { publicFourmilierePayload, resetPublicFourmiliereSnapshot } from '../api/fourmiliere/public.js';

const now = Date.parse('2027-01-01T12:00:00Z');
const snapshot = publicSnapshotDate(now);

function preciseStamp(value: string): boolean {
  return /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value) || /\d{2}:\d{2}:\d{2}/.test(value);
}

describe('fourmiliere public sanitizer', () => {
  it('keeps only the allowlisted bot fields and drops an injected secret', () => {
    const published = sanitizePublicFourmiliere({
      exemple: false,
      generated_at: '2027-01-01T12:00:00Z',
      bots: [{
        id: 'bot-secret',
        name: 'Bot 01',
        pole: 'Création',
        status: 'working',
        verbe: 'écrit',
        updated_at: `${snapshot}T10:00:00Z`,
        task: 'dossier privé',
        thought: 'note interne',
        message: 'texte de message',
        secret_note: 'champ injecté',
      }],
    }, now, ['bot-secret']);
    expect(published.bots).toHaveLength(1);
    expect(Object.keys(published.bots[0] ?? {}).sort()).toEqual([...PUBLIC_BOT_FIELDS].sort());
    expect(published.bots[0]).toEqual({
      nom: 'Bot 01',
      pole: 'Création',
      actif_aujourdhui: true,
    });
    expect(published.date_instantane).toBe(snapshot);
    expect(published).not.toHaveProperty('depuis');
    const raw = JSON.stringify(published);
    expect(raw).not.toContain('depuis');
    expect(raw).not.toContain('bot-secret');
    expect(raw).not.toContain('dossier privé');
    expect(raw).not.toContain('note interne');
    expect(raw).not.toContain('texte de message');
    expect(raw).not.toContain('champ injecté');
    expect(raw).not.toContain('écrit');
    expect(preciseStamp(raw)).toBe(false);
  });

  it('never dates the snapshot on the current Paris day and drops current-day activity', () => {
    expect(snapshot).toBe('2026-12-31');
    expect(snapshot).not.toBe(parisCalendarDate(now));
    const published = sanitizePublicFourmiliere({
      bots: [{
        id: 'bot-live',
        name: 'Bot 02',
        pole: 'Vision',
        status: 'working',
        updated_at: '2027-01-01T11:00:00Z',
      }],
    }, now, ['bot-live']);
    expect(published.date_instantane).toBe('2026-12-31');
    expect(published.bots[0]?.actif_aujourdhui).toBe(false);
    expect(preciseStamp(JSON.stringify(published))).toBe(false);
  });

  it('excludes an id outside the allowlist even when that bot is active', () => {
    const published = sanitizePublicFourmiliere({
      bots: [
        { id: 'bot-listed', name: 'Bot 03', pole: 'Machines', status: 'working', updated_at: `${snapshot}T09:00:00Z` },
        { id: 'bot-outside', name: 'Bot 04', pole: 'Vision', status: 'working', updated_at: `${snapshot}T09:30:00Z` },
      ],
    }, now, ['bot-listed']);
    expect(published.bots.map((bot) => bot.nom)).toEqual(['Bot 03']);
    expect(published.bots[0]?.pole).toBe('Machines');
    expect(JSON.stringify(published)).not.toContain('Bot 04');
    expect(JSON.stringify(published)).not.toContain('bot-outside');
  });

  it('serves only EXEMPLE data when the allowlist is empty', async () => {
    const previous = process.env.FOURMILIERE_PUBLIC_IDS;
    delete process.env.FOURMILIERE_PUBLIC_IDS;
    resetPublicFourmiliereSnapshot();
    const liveLooking = sanitizePublicFourmiliere({
      exemple: false,
      bots: [{ id: 'bot-live', name: 'Bot 05', pole: 'Vision', status: 'working', updated_at: `${snapshot}T10:00:00Z` }],
    }, now, []);
    expect(liveLooking.bots).toEqual([]);
    const payload = await publicFourmilierePayload(now);
    expect(payload.exemple).toBe(true);
    expect(payload.date_instantane).toBe(snapshot);
    expect(payload.bots.some((bot) => bot.nom === 'Bot 01')).toBe(true);
    expect(JSON.stringify(payload)).not.toContain('depuis');
    if (previous === undefined) delete process.env.FOURMILIERE_PUBLIC_IDS;
    else process.env.FOURMILIERE_PUBLIC_IDS = previous;
  });

  it('still serves a listed bot by id after it is renamed', () => {
    const published = sanitizePublicFourmiliere({
      bots: [{
        id: 'bot-listed',
        name: 'Bot 03 renommé',
        pole: 'Machines',
        status: 'idle',
        updated_at: `${snapshot}T08:00:00Z`,
      }],
    }, now, ['bot-listed']);
    expect(published.bots).toEqual([{
      nom: 'Bot 03 renommé',
      pole: 'Machines',
      actif_aujourdhui: false,
    }]);
  });
});
