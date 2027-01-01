import { describe, expect, it } from 'vitest';
import {
  PUBLIC_BOT_FIELDS,
  parisCalendarDate,
  parisDateMinus,
  publicSnapshotDate,
  publishStoredPublicSnapshot,
  sanitizePublicFourmiliere,
} from '../api/fourmiliere-public.js';
import { publicFourmilierePayload } from '../api/fourmiliere/public.js';
import { labelHash } from '../api/protected-names.js';

const morning = Date.parse('2027-01-01T08:00:00Z');
const evening = Date.parse('2027-01-01T21:30:00Z');
const snapshot = publicSnapshotDate(morning);

function storedRow(date: string) {
  return {
    date_instantane: date,
    bots: [
      { agent_id: 'bot-listed', nom: 'Public Listed', pole: 'Machines', actif_aujourdhui: true },
      { agent_id: 'bot-outside', nom: 'Public Outside', pole: 'Vision', actif_aujourdhui: true },
    ],
  };
}

describe('fourmiliere public snapshot', () => {
  it('serves EXEMPLE when the public row is absent', async () => {
    const payload = await publicFourmilierePayload(morning, { FOURMILIERE_PUBLIC_IDS: 'bot-listed' }, async () => null);
    expect(payload.exemple).toBe(true);
    expect(payload.date_instantane).toBe(snapshot);
    expect(payload.bots.some((bot) => bot.nom === 'Bot 01')).toBe(true);
    expect(JSON.stringify(payload)).not.toContain('agent_id');
  });

  it('serves EXEMPLE when the stored date is older than J-2', async () => {
    const tooOld = parisDateMinus(morning, 3);
    expect(publishStoredPublicSnapshot(storedRow(tooOld), morning, ['bot-listed'])).toBeNull();
    const payload = await publicFourmilierePayload(
      morning,
      { FOURMILIERE_PUBLIC_IDS: 'bot-listed' },
      async () => storedRow(tooOld)
    );
    expect(payload.exemple).toBe(true);
    expect(payload.date_instantane).toBe(snapshot);
    expect(JSON.stringify(payload)).not.toContain('Public Listed');
  });

  it('serves EXEMPLE when the stored date is the current Paris day', async () => {
    const payload = await publicFourmilierePayload(
      morning,
      { FOURMILIERE_PUBLIC_IDS: 'bot-listed' },
      async () => storedRow(parisCalendarDate(morning))
    );
    expect(payload.exemple).toBe(true);
  });

  it('filters the stored row by allowlisted agent id and never exposes agent_id', async () => {
    const payload = await publicFourmilierePayload(
      morning,
      { FOURMILIERE_PUBLIC_IDS: 'bot-listed' },
      async () => storedRow(snapshot)
    );
    expect(payload.exemple).toBe(false);
    expect(payload.date_instantane).toBe(snapshot);
    expect(payload.bots).toEqual([{ nom: 'Public Listed', pole: 'Machines', actif_aujourdhui: true }]);
    expect(Object.keys(payload.bots[0] ?? {}).sort()).toEqual([...PUBLIC_BOT_FIELDS].sort());
    const raw = JSON.stringify(payload);
    expect(raw).not.toContain('agent_id');
    expect(raw).not.toContain('bot-listed');
    expect(raw).not.toContain('bot-outside');
    expect(raw).not.toContain('Public Outside');
  });

  it('keeps a J-2 snapshot and returns the same body at two hours of the same day', async () => {
    const j2 = parisDateMinus(morning, 2);
    const readRow = async () => storedRow(j2);
    const env = { FOURMILIERE_PUBLIC_IDS: 'bot-listed' };
    const first = await publicFourmilierePayload(morning, env, readRow);
    const second = await publicFourmilierePayload(evening, env, readRow);
    expect(first.date_instantane).toBe(j2);
    expect(first).toEqual(second);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it('serves only EXEMPLE data when the allowlist is empty', async () => {
    const payload = await publicFourmilierePayload(morning, {}, async () => storedRow(snapshot));
    expect(payload.exemple).toBe(true);
    expect(payload.bots.some((bot) => bot.nom === 'Bot 01')).toBe(true);
    expect(JSON.stringify(payload)).not.toContain('Public Listed');
  });

  it('returns only the two public bots when protected ids and a group id are allowlisted by mistake', async () => {
    const labels = ['Label Alpha', 'Label Beta'];
    const hashes = labels.map((label) => labelHash(label));
    const secretPole = 'MarqueurPoleSecret';
    const row = {
      date_instantane: snapshot,
      bots: [
        { agent_id: 'pub-01', nom: 'Public Un', pole: 'Création', actif_aujourdhui: true },
        { agent_id: 'pub-02', nom: 'Public Deux', pole: 'Vision', actif_aujourdhui: false },
        { agent_id: 'prot-a', nom: labels[0], pole: secretPole, actif_aujourdhui: true },
        { agent_id: 'prot-b', nom: 'label   beta', pole: secretPole, actif_aujourdhui: true },
        { agent_id: 'grp-01', nom: 'Groupe Un', pole: 'Groupe', actif_aujourdhui: true },
        { agent_id: 'grp-type', nom: 'Groupe Type', pole: 'Vision', type: 'groupe', actif_aujourdhui: true },
        { agent_id: 'no-pole', nom: 'Sans Pole', actif_aujourdhui: true },
        { agent_id: 'no-nom', pole: 'Vision', actif_aujourdhui: true },
      ],
    };
    const ids = 'pub-01,pub-02,prot-a,prot-b,grp-01,grp-type,no-pole,no-nom';
    const payload = await publicFourmilierePayload(
      morning,
      { FOURMILIERE_PUBLIC_IDS: ids },
      async () => row,
      hashes
    );
    expect(payload.exemple).toBe(false);
    expect(payload.bots).toEqual([
      { nom: 'Public Un', pole: 'Création', actif_aujourdhui: true },
      { nom: 'Public Deux', pole: 'Vision', actif_aujourdhui: false },
    ]);
    const raw = JSON.stringify(payload);
    expect(raw).not.toContain(secretPole);
    expect(raw).not.toContain('Label Alpha');
    expect(raw).not.toContain('label   beta');
    expect(raw).not.toContain('Groupe Un');
    expect(raw).not.toContain('grp-01');
    expect(raw).not.toContain('prot-a');
    expect(raw).not.toContain('prot-b');
    expect(raw).not.toContain('Sans Pole');
  });

  it('keeps the example sanitizer free of private fields', () => {
    const published = sanitizePublicFourmiliere({
      exemple: true,
      bots: [{
        id: 'bot-secret',
        name: 'Bot 01',
        pole: 'Création',
        status: 'working',
        updated_at: '2027-01-01T10:00:00Z',
        task: 'dossier privé',
      }],
    }, morning);
    expect(published.exemple).toBe(true);
    expect(published.bots[0]).toEqual({ nom: 'Bot 01', pole: 'Création', actif_aujourdhui: true });
    const raw = JSON.stringify(published);
    expect(raw).not.toContain('bot-secret');
    expect(raw).not.toContain('dossier privé');
    expect(raw).not.toContain('updated_at');
  });
});
