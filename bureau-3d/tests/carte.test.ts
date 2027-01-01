import { describe, expect, it } from 'vitest';
import { answerMatches, hashAnswer, normalizeAnswer } from '../src/carte/answer';
import { catalogOrExample, exampleCatalog } from '../src/carte/catalog';
import { allLit, liesOnYinYang, yinYangLieux } from '../src/carte/yinyang';
import { hashAnswer as hashOnServer, normalizeAnswer as normalizeOnServer, readCatalog } from '../api/carte-store.js';

describe('carte answers', () => {
  it('normalizes case, accents, and spaces before hashing', async () => {
    expect(normalizeAnswer('  Le LIT ')).toBe('le lit');
    expect(normalizeAnswer('Été')).toBe('ete');
    expect(normalizeOnServer('  Le LIT ')).toBe('le lit');
    const hash = await hashAnswer('le lit');
    expect(hash).toBe(hashOnServer('LE LIT'));
    expect(await answerMatches('  LE lit ', hash)).toBe(true);
    expect(await answerMatches('la tour', hash)).toBe(false);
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
        reponse_hash: 'a'.repeat(64),
        lieu: { x: 0, y: 3 },
      }],
      final: { titre: 'Quête finale' },
    });
    expect(live.exemple).toBe(false);
    expect(live.merchants).toHaveLength(1);
  });

  it('reads the labelled EXEMPLE catalog when Neon is not configured', async () => {
    const catalog = await readCatalog();
    expect(catalog.exemple).toBe(true);
    expect(catalog.merchants.length).toBeGreaterThanOrEqual(6);
    expect(catalog.merchants.every((merchant) => merchant.reponse_hash.length === 64)).toBe(true);
  });
});
