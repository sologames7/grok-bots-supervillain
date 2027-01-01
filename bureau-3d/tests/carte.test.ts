import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { answerMatches, hashAnswer, normalizeAnswer } from '../src/carte/answer';
import { catalogOrExample, exampleCatalog, merchantProgress, parseCatalog, shouldOpenFinal } from '../src/carte/catalog';
import { allLit, liesOnYinYang, yinYangLieux } from '../src/carte/yinyang';
import {
  allowAttempt,
  hashAnswer as hashOnServer,
  hashesEqual,
  normalizeAnswer as normalizeOnServer,
  publicCatalog,
  readCatalog,
  resetAttempts,
  setCatalogForTests,
  verifyAnswer,
} from '../api/carte-store.js';

const storeSource = readFileSync(new URL('../api/carte-store.js', import.meta.url), 'utf8');

afterEach(() => {
  setCatalogForTests(null);
  resetAttempts();
});

function syntheticCatalog() {
  return {
    exemple: false,
    final: {
      titre: 'Fin de test',
      enigme: 'Question finale de test',
      reponse_hash: hashOnServer('omega test'),
    },
    merchants: [
      {
        id: 'm1',
        nom: 'Marchand test',
        enigme: 'Question de test',
        reponse_hash: hashOnServer('alpha test'),
        lieu: { x: 0, y: 3 },
      },
    ],
  };
}

describe('carte answers', () => {
  it('normalizes case, accents, and spaces before hashing', async () => {
    expect(normalizeAnswer('  Le LIT ')).toBe('le lit');
    expect(normalizeAnswer('Été')).toBe('ete');
    expect(normalizeOnServer('  Le LIT ')).toBe('le lit');
    const hash = await hashAnswer('le lit');
    expect(hash).toBe(hashOnServer('LE LIT'));
    expect(await answerMatches('  LE lit ', hash)).toBe(true);
    expect(await answerMatches('la tour', hash)).toBe(false);
    expect(hashesEqual(hash, hashOnServer('le lit'))).toBe(true);
    expect(hashesEqual(hash, hashOnServer('la tour'))).toBe(false);
  });
});

describe('yin-yang lieux', () => {
  it('places every generated point on the yin-yang curves', () => {
    const points = yinYangLieux();
    expect(points).toHaveLength(8);
    for (const point of points) {
      expect(liesOnYinYang(point, 0.08)).toBe(true);
    }
    expect(liesOnYinYang({ x: 2.5, y: 2.5 }, 0.08)).toBe(false);
  });

  it('unlocks the final quest only when every merchant is lit', () => {
    const ids = exampleCatalog().merchants.map((merchant) => merchant.id);
    expect(allLit([], ids)).toBe(false);
    expect(allLit(ids.slice(0, 3), ids)).toBe(false);
    expect(allLit(ids, ids)).toBe(true);
  });
});

describe('carte catalog fallback', () => {
  it('uses the labelled EXEMPLE catalog when the private source is empty', () => {
    const fallback = catalogOrExample({ merchants: [] });
    expect(fallback.exemple).toBe(true);
    expect(fallback.merchants.length).toBeGreaterThanOrEqual(6);
    expect(fallback.merchants.length).toBeLessThanOrEqual(8);
    expect(fallback.final.titre).toBe('Quête finale');
    const live = catalogOrExample({
      merchants: [{
        id: 'm1',
        nom: 'Marchand',
        enigme: 'Une énigme.',
        lieu: { x: 0, y: 3 },
        resolu: false,
      }],
      final: { titre: 'Quête finale' },
    });
    expect(live.exemple).toBe(false);
    expect(live.merchants).toHaveLength(1);
    expect(live.merchants[0]?.reponse_hash).toBeUndefined();
  });

  it('keeps the example hashes on the server fallback and strips them from the public catalog', async () => {
    const previousFleet = process.env.FLEET_DB_URL;
    const previousDb = process.env.DATABASE_URL;
    process.env.FLEET_DB_URL = '';
    process.env.DATABASE_URL = '';
    try {
      const catalog = await readCatalog();
      expect(catalog.exemple).toBe(true);
      expect(catalog.merchants.every((merchant) => merchant.reponse_hash.length === 64)).toBe(true);
      const published = await publicCatalog('token');
      const raw = JSON.stringify(published);
      expect(raw).not.toContain('reponse_hash');
      expect(raw).not.toContain('final_hash');
      expect(published.merchants[0]).toEqual({
        id: published.merchants[0]?.id,
        nom: published.merchants[0]?.nom,
        enigme: published.merchants[0]?.enigme,
        lieu: published.merchants[0]?.lieu,
        resolu: false,
      });
    } finally {
      if (previousFleet == null) delete process.env.FLEET_DB_URL;
      else process.env.FLEET_DB_URL = previousFleet;
      if (previousDb == null) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousDb;
    }
  });

  it('reads the grokbot schema instead of unqualified public tables', () => {
    expect(storeSource).toContain('grokbot.carte_enigmes');
    expect(storeSource).toContain('grokbot.carte_meta');
    expect(storeSource).toContain('grokbot.carte_progress');
    expect(storeSource).not.toMatch(/FROM carte_enigmes/);
    expect(storeSource).not.toMatch(/FROM carte_meta/);
    expect(storeSource).not.toMatch(/FROM carte_progress/);
  });
});

describe('carte verifier', () => {
  it('checks a synthetic answer on the server and hides the final riddle until every merchant is solved', async () => {
    setCatalogForTests(syntheticCatalog());
    const before = await publicCatalog('joueur');
    expect(JSON.stringify(before)).not.toMatch(/reponse_hash|final_hash|omega test|alpha test/);
    expect(before.final.enigme).toBeUndefined();
    expect(await verifyAnswer('joueur', 'final', 'omega test')).toEqual({ ok: false });
    expect(await verifyAnswer('joueur', 'm1', 'mauvaise')).toEqual({ ok: false });
    expect(await verifyAnswer('joueur', 'm1', '  ALPHA test ')).toEqual({ ok: true });
    const after = await publicCatalog('joueur');
    expect(after.merchants[0]?.resolu).toBe(true);
    expect(after.final.final_disponible).toBe(true);
    expect(after.final.enigme).toBe('Question finale de test');
    expect(JSON.stringify(after)).not.toContain(hashOnServer('omega test'));
    expect(await verifyAnswer('joueur', 'final', 'omega test')).toEqual({ ok: true });
    const done = await publicCatalog('joueur');
    expect(done.final.resolu).toBe(true);
    expect(merchantProgress(['m1', 'final'], syntheticCatalog().merchants)).toEqual({ done: 1, total: 1 });
  });

  it('ends at the title when every merchant is solved and no final hash exists', async () => {
    setCatalogForTests({
      exemple: false,
      final: { titre: 'Quête finale', enigme: 'Question finale de test', reponse_hash: '' },
      merchants: [{
        id: 'm1',
        nom: 'Marchand test',
        enigme: 'Question de test',
        reponse_hash: hashOnServer('alpha test'),
        lieu: { x: 0, y: 3 },
      }],
    });
    expect(await verifyAnswer('joueur', 'm1', 'alpha test')).toEqual({ ok: true });
    const published = await publicCatalog('joueur');
    expect(published.final.final_disponible).toBe(false);
    expect(published.final.enigme).toBeUndefined();
    expect(published.final.titre).toBe('Quête finale');
    expect(JSON.stringify(published)).not.toMatch(/reponse_hash|final_hash/);
    expect(shouldOpenFinal(published.final)).toBe(false);
    expect(await verifyAnswer('joueur', 'final', 'omega test')).toEqual({ ok: false });
  });

  it('opens the final question only when the server marks it available', () => {
    expect(shouldOpenFinal({ final_disponible: false, enigme: 'Question finale de test' })).toBe(false);
    expect(shouldOpenFinal({ final_disponible: true, enigme: 'Question finale de test' })).toBe(true);
    expect(shouldOpenFinal({ final_disponible: true, enigme: 'Question finale de test', resolu: true })).toBe(false);
  });

  it('counts merchants only, even after the final riddle is solved', () => {
    const merchants = [{ id: 'm1' }, { id: 'm2' }];
    expect(merchantProgress(['m1', 'm2'], merchants)).toEqual({ done: 2, total: 2 });
    expect(merchantProgress(['m1', 'm2', 'final'], merchants)).toEqual({ done: 2, total: 2 });
  });

  it('allows ten checks a minute and refuses the next one', () => {
    for (let i = 0; i < 10; i += 1) expect(allowAttempt('joueur')).toBe(true);
    expect(allowAttempt('joueur')).toBe(false);
  });

  it('accepts a live catalog payload that has no hash', () => {
    const parsed = parseCatalog({
      merchants: [{ id: 'm1', nom: 'Marchand', enigme: 'Question', lieu: { x: 1, y: 2 }, resolu: true }],
      final: { titre: 'Fin' },
    }, false);
    expect(parsed?.merchants[0]?.resolu).toBe(true);
    expect(parsed?.merchants[0]?.reponse_hash).toBeUndefined();
  });
});
