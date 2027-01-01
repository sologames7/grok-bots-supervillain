import { describe, expect, it } from 'vitest';
import { labelHash } from '../api/protected-names.js';
import { PUBLIC_BOT_FIELDS, sanitizePublicFourmiliere } from '../api/fourmiliere-public.js';

const now = Date.parse('2027-01-01T12:00:00Z');

describe('fourmiliere public sanitizer', () => {
  it('keeps only the allowlisted bot fields and drops an injected secret', () => {
    const published = sanitizePublicFourmiliere({
      exemple: true,
      generated_at: '2027-01-01T12:00:00Z',
      bots: [{
        id: 'bot-secret',
        name: 'Bot 01',
        pole: 'Création',
        status: 'working',
        verbe: 'écrit',
        updated_at: '2027-01-01T11:55:00Z',
        task: 'dossier privé',
        thought: 'note interne',
        message: 'texte de message',
        secret_note: 'champ injecté',
      }],
    }, now);
    expect(published.bots).toHaveLength(1);
    expect(Object.keys(published.bots[0] ?? {}).sort()).toEqual([...PUBLIC_BOT_FIELDS].sort());
    expect(published.bots[0]).toEqual({
      nom: 'Bot 01',
      pole: 'Création',
      etat: 'actif',
      depuis: '<10 min',
    });
    const raw = JSON.stringify(published);
    expect(raw).not.toContain('bot-secret');
    expect(raw).not.toContain('dossier privé');
    expect(raw).not.toContain('note interne');
    expect(raw).not.toContain('texte de message');
    expect(raw).not.toContain('champ injecté');
    expect(raw).not.toContain('2027-01-01T11:55:00Z');
    expect(raw).not.toContain('écrit');
  });

  it('excludes a protected fingerprint and buckets older activity', () => {
    const label = 'Label Alpha';
    const published = sanitizePublicFourmiliere({
      bots: [
        { name: label, pole: 'Vision', status: 'working', updated_at: '2027-01-01T11:59:00Z', id: 'prot-a' },
        { name: 'Bot 02', pole: 'Vision', status: 'idle', updated_at: '2027-01-01T11:20:00Z' },
        { name: 'Bot 03', pole: 'Machines', status: 'idle', updated_at: '2027-01-01T09:00:00Z' },
      ],
    }, now, [labelHash(label)]);
    expect(published.bots.map((bot) => bot.nom)).toEqual(['Bot 02', 'Bot 03']);
    expect(published.bots[0]?.depuis).toBe('<1 h');
    expect(published.bots[1]?.depuis).toBe('plus');
    expect(published.bots[0]?.etat).toBe('au repos');
    expect(JSON.stringify(published)).not.toContain(label);
  });
});
