import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeFleet, type BotAgent, type FleetData } from '../src/types/fleet';
import { layoutRaft } from '../src/raft/layout';

const example = normalizeFleet(
  JSON.parse(readFileSync(resolve(__dirname, '../public/data/fleet.example.json'), 'utf8')) as FleetData
);

describe('raft layout', () => {
  it('places one post per non-archived bot, grouped by pole', () => {
    const layout = layoutRaft(example.agents);
    const active = example.agents.filter((agent) => agent.status !== 'archived');
    const posts = layout.modules.flatMap((module) => module.posts);

    expect(layout.modules).toHaveLength(3);
    expect(posts).toHaveLength(active.length);
    expect(posts.some((post) => post.agentId === 'Bot_16')).toBe(false);
    expect(layout.cradleAgentId).toBe('CEO_Center');

    for (const module of layout.modules) {
      const members = active.filter((agent) => agent.pole === module.pole);
      expect(module.posts).toHaveLength(members.length);
      expect(module.posts.map((post) => post.agentId).sort()).toEqual(members.map((agent) => agent.id).sort());
    }
  });

  it('adds one post when a pole gains a bot', () => {
    const before = layoutRaft(example.agents);
    const relaisBefore = before.modules.find((module) => module.pole === 'Relais')?.posts.length ?? 0;
    const extra: BotAgent = {
      id: 'Bot_17',
      label: 'Bot 17',
      zone: 'South',
      status: 'active',
      origin: 'Local',
      activity: 'Arriving',
      currentTask: null,
      lastThought: null,
      tokenQuota: { used: 0, limit: 10 },
      pole: 'Relais',
      color: 'orange',
    };
    const after = layoutRaft([...example.agents, extra]);
    const relaisAfter = after.modules.find((module) => module.pole === 'Relais')?.posts.length ?? 0;
    expect(relaisAfter).toBe(relaisBefore + 1);
  });
});
