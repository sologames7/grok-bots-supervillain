import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeFleetCounts, normalizeFleet, type FleetData } from '../src/types/fleet';

const example = JSON.parse(
  readFileSync(resolve(__dirname, '../public/data/fleet.example.json'), 'utf8')
) as FleetData;

describe('fleet loading and normalization', () => {
  it('keeps poles, colors, archived bots, crew, and the cradle from the example fleet', () => {
    const fleet = normalizeFleet(example);
    const poles = new Set(fleet.agents.filter((agent) => agent.status !== 'archived').map((agent) => agent.pole));
    expect([...poles].sort()).toEqual(['Atelier', 'Relais', 'Veille']);
    expect(fleet.agents.every((agent) => agent.color === 'violet' || agent.color === 'blue' || agent.color === 'orange')).toBe(true);

    const archived = fleet.agents.filter((agent) => agent.status === 'archived');
    expect(archived).toHaveLength(1);
    expect(archived[0]?.id).toBe('Bot_16');

    expect(fleet.crew).toHaveLength(1);
    expect(fleet.crew?.[0]?.kind).toBe('human');
    expect(fleet.crew?.[0]?.id).toBe('crew_a');

    const cradles = fleet.agents.filter((agent) => agent.cradle === true);
    expect(cradles).toHaveLength(1);
    expect(cradles[0]?.id).toBe('CEO_Center');

    const counts = computeFleetCounts(fleet.agents, fleet.crew);
    expect(counts.archived).toBe(1);
    expect(counts.crew).toBe(1);
  });

  it('drops an unknown pole color and a cradle flag that is not true', () => {
    const fleet = normalizeFleet({
      timestamp: '2026-12-29T00:00:00Z',
      agents: [
        {
          id: 'Bot_A',
          label: 'Bot A',
          zone: 'North',
          status: 'idle',
          origin: 'Local',
          activity: 'Waiting',
          currentTask: null,
          lastThought: null,
          tokenQuota: { used: 1, limit: 10 },
          pole: '  Veille  ',
          color: 'pink' as never,
          cradle: false,
        },
      ],
      crew: [{ id: 'crew_b', label: '', kind: 'human' }],
    });

    expect(fleet.agents[0]?.pole).toBe('Veille');
    expect(fleet.agents[0]?.color).toBeUndefined();
    expect(fleet.agents[0]?.cradle).toBeUndefined();
    expect(fleet.crew?.[0]?.label).toBe('crew_b');
  });
});
