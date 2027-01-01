import { describe, expect, it } from 'vitest';
import { exampleFlotteEtat, finishedSince, normalizeFlotteEtat, pontNickel } from '../src/flotte/etat';
import { SNAP_TURN, snapTurnStep, teleportAiming, teleportArc, triggerEdge } from '../src/walk/xrInput';

describe('project deck state', () => {
  it('reads project lists and marks a missing list as example fallback', () => {
    const live = normalizeFlotteEtat({
      bots: [{ id: 'Bot_01', name: 'Bot 01', pole: 'Vision', status: 'working' }],
      projets_en_cours: [{ id: 'projet-a', nom: 'Projet A' }],
      projets_termines: [{ id: 'projet-c', nom: 'Projet C', termine_le: 't' }],
    }, 'qg');
    expect(live?.projetsExemple).toBe(false);
    expect(live?.projets_en_cours[0]?.nom).toBe('Projet A');
    expect(live?.projets_termines[0]?.termine_le).toBe('t');

    const snap = normalizeFlotteEtat({
      bots: [{ id: 'Bot_02', label: 'Bot 02', pole: 'Veille', status: 'idle' }],
    }, 'snapshot');
    expect(snap?.projetsExemple).toBe(true);
  });

  it('triggers the rise only when an in-progress project becomes finished', () => {
    const before = exampleFlotteEtat();
    const moved = before.projets_en_cours[0];
    const after = {
      ...before,
      projets_en_cours: before.projets_en_cours.slice(1),
      projets_termines: [...before.projets_termines, { ...moved, termine_le: 't2' }],
    };
    expect(finishedSince(before, after).map((projet) => projet.id)).toEqual([moved.id]);
    expect(finishedSince(after, after)).toEqual([]);
    expect(finishedSince(null, after)).toEqual([]);
  });

  it('turns the deck nickel only when no project is in progress', () => {
    expect(pontNickel({ projets_en_cours: [{ id: 'projet-a', nom: 'Projet A' }] })).toBe(false);
    expect(pontNickel({ projets_en_cours: [] })).toBe(true);
  });
});

describe('xr input mapping', () => {
  it('aims teleport from the left stick and snap-turns once per flick', () => {
    expect(teleportAiming({ x: 0, y: -0.8 })).toBe(true);
    expect(teleportAiming({ x: 0.05, y: 0.05 })).toBe(false);
    const first = snapTurnStep(0.9, false);
    expect(first.turn).toBe(-SNAP_TURN);
    expect(first.latched).toBe(true);
    expect(snapTurnStep(0.9, true).turn).toBe(0);
    expect(snapTurnStep(0, true).latched).toBe(false);
    expect(snapTurnStep(-0.9, false).turn).toBe(SNAP_TURN);
  });

  it('fires interact on the trigger edge and lands the arc on the floor', () => {
    expect(triggerEdge(true, false)).toBe(true);
    expect(triggerEdge(true, true)).toBe(false);
    const arc = teleportArc({ x: 0, y: 1.6, z: 0 }, { x: 0, y: -0.2, z: -1 }, 0.54);
    expect(arc[arc.length - 1].y).toBe(0.54);
    expect(arc.length).toBeGreaterThan(2);
  });
});
