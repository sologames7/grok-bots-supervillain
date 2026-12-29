import type { BotAgent, PoleColor } from '@/types';
import { isPoleColor } from '@/types';

const COLOR_ORDER: PoleColor[] = ['violet', 'blue', 'orange', 'cyan', 'red', 'yellow', 'green'];
const CELL = 1.18;
const STAND_Y = 0.62;

export const RAFT_SLOTS: Array<{ x: number; z: number }> = [
  { x: -6.7, z: -5.2 },
  { x: 6.7, z: -5.2 },
  { x: -6.8, z: 0.4 },
  { x: 6.8, z: 0.4 },
  { x: -6.7, z: 5.6 },
  { x: 6.7, z: 5.6 },
  { x: 0, z: 12.1 },
];

export interface RaftPost {
  agentId: string;
  position: [number, number, number];
}

export interface RaftModuleLayout {
  pole: string;
  color: PoleColor;
  slot: { x: number; z: number };
  posts: RaftPost[];
}

export interface RaftLayout {
  modules: RaftModuleLayout[];
  cradleAgentId: string | null;
}

function moduleColor(agents: BotAgent[]): PoleColor {
  const found = agents.find((agent) => isPoleColor(agent.color));
  return found && isPoleColor(found.color) ? found.color : 'violet';
}

export function layoutRaft(agents: BotAgent[]): RaftLayout {
  const active = agents.filter((agent) => agent.status !== 'archived' && Boolean(agent.pole));
  const grouped = new Map<string, BotAgent[]>();
  for (const agent of active) {
    const pole = agent.pole!;
    const list = grouped.get(pole) ?? [];
    list.push(agent);
    grouped.set(pole, list);
  }

  const poles = [...grouped.keys()].sort((a, b) => {
    const colorA = COLOR_ORDER.indexOf(moduleColor(grouped.get(a)!));
    const colorB = COLOR_ORDER.indexOf(moduleColor(grouped.get(b)!));
    return colorA - colorB || a.localeCompare(b);
  });

  const modules = poles.map((pole, index) => {
    const members = (grouped.get(pole) ?? []).slice().sort((a, b) => a.id.localeCompare(b.id));
    const slot = RAFT_SLOTS[index % RAFT_SLOTS.length];
    const cols = members.length <= 1 ? 1 : members.length <= 4 ? 2 : 3;
    const rows = Math.ceil(members.length / cols);
    const width = cols * CELL;
    const depth = rows * CELL;
    const posts = members.map((agent, memberIndex) => {
      const col = memberIndex % cols;
      const row = Math.floor(memberIndex / cols);
      const x = slot.x - width / 2 + CELL / 2 + col * CELL;
      const z = slot.z - depth / 2 + CELL / 2 + row * CELL;
      return { agentId: agent.id, position: [x, STAND_Y, z] as [number, number, number] };
    });
    return { pole, color: moduleColor(members), slot, posts };
  });

  const cradle = agents.find((agent) => agent.cradle === true && agent.status !== 'archived');
  return { modules, cradleAgentId: cradle?.id ?? null };
}
