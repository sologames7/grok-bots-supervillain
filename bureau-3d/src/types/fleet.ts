export type BotStatus = 'active' | 'idle' | 'blocked' | 'offline' | 'archived';
export type HairStyle = 'short' | 'spiky' | 'bob' | 'bald' | 'ponytail';
export type Accessory = 'none' | 'glasses' | 'cap' | 'headset' | 'crown';
export type Expression = 'happy' | 'focused' | 'chill' | 'alert';
export type AgentRoom = 'vision' | 'bureau' | 'pont' | (string & {});
export type PoleColor = 'violet' | 'blue' | 'orange' | 'cyan' | 'red' | 'yellow' | 'green';

export const POLE_COLORS: Record<PoleColor, string> = {
  violet: '#8b5cf6',
  blue: '#3b82f6',
  orange: '#f97316',
  cyan: '#06b6d4',
  red: '#ef4444',
  yellow: '#eab308',
  green: '#22c55e',
};

export function isPoleColor(value: unknown): value is PoleColor {
  return typeof value === 'string' && value in POLE_COLORS;
}

export function poleHex(agent: Pick<BotAgent, 'color'>): string | null {
  return isPoleColor(agent.color) ? POLE_COLORS[agent.color] : null;
}

export interface MiiAppearance {
  skinColor: string;
  shirtColor: string;
  hairStyle: HairStyle;
  hairColor: string;
  accessory: Accessory;
  expression: Expression;
}

export interface TokenQuota {
  used: number;
  limit: number;
}

export interface BotAgent {
  id: string;
  label: string;
  zone: string;
  status: BotStatus;
  origin: string;
  activity: string;
  currentTask: string | null;
  lastThought: string | null;
  tokenQuota: TokenQuota;
  bio?: string;
  position?: [number, number, number];
  mii?: MiiAppearance;
  usageShare?: number;
  group?: string;
  room?: AgentRoom;
  pole?: string;
  color?: PoleColor;
}

export interface CrewMember {
  id: string;
  label: string;
  group?: string;
  kind: 'human';
  room?: AgentRoom;
  position?: [number, number, number];
}

export interface FleetData {
  timestamp: string;
  agents: BotAgent[];
  crew?: CrewMember[];
  weeklyUsagePercent?: number;
  weeklyUsageResetsAt?: string;
  plan?: string;
  source?: 'neon' | 'example';
}

export interface FleetCounts {
  active: number;
  idle: number;
  blocked: number;
  offline: number;
  archived: number;
  crew: number;
  total: number;
}

export interface AggregateQuota {
  used: number;
  limit: number;
  percentage: number;
}

export const DEFAULT_MII: MiiAppearance = {
  skinColor: '#f5d0c5',
  shirtColor: '#4a90d9',
  hairStyle: 'short',
  hairColor: '#3d2314',
  accessory: 'none',
  expression: 'happy',
};

export const ZONE_COLORS: Record<string, string> = {
  Center: '#6366f1',
  North: '#14b8a6',
  East: '#f97316',
  South: '#8b5cf6',
  West: '#22c55e',
  Ship: '#d4a017',
};

export function isArchived(agent: Pick<BotAgent, 'status'>): boolean {
  return agent.status === 'archived';
}

export function normalizeAgent(agent: BotAgent): BotAgent {
  const used = agent.tokenQuota?.used;
  const limit = agent.tokenQuota?.limit;
  return {
    ...agent,
    label: agent.label || agent.id,
    zone: agent.zone || '',
    origin: agent.origin || '',
    activity: agent.activity || '',
    currentTask: agent.currentTask ?? null,
    lastThought: agent.lastThought ?? null,
    status: agent.status === 'active' || agent.status === 'idle' || agent.status === 'blocked' || agent.status === 'offline' || agent.status === 'archived'
      ? agent.status
      : 'offline',
    tokenQuota: {
      used: Number.isFinite(used) ? used : 0,
      limit: Number.isFinite(limit) ? limit : 0,
    },
    pole: typeof agent.pole === 'string' && agent.pole.trim() ? agent.pole.trim().slice(0, 48) : undefined,
    color: isPoleColor(agent.color) ? agent.color : undefined,
  };
}

export function normalizeFleet(data: FleetData): FleetData {
  return {
    ...data,
    agents: (data.agents || []).map(normalizeAgent),
    crew: Array.isArray(data.crew)
      ? data.crew
          .filter((member) => member && typeof member.id === 'string' && member.id)
          .map((member) => ({
            ...member,
            label: member.label || member.id,
            kind: 'human' as const,
          }))
      : [],
  };
}

export function computeFleetCounts(agents: BotAgent[], crew: CrewMember[] = []): FleetCounts {
  const counts = agents.reduce(
    (acc, agent) => {
      if (agent.status === 'archived') {
        acc.archived++;
        return acc;
      }
      if (agent.status === 'active' || agent.status === 'idle' || agent.status === 'blocked' || agent.status === 'offline') {
        acc[agent.status]++;
      } else {
        acc.offline++;
      }
      acc.total++;
      return acc;
    },
    { active: 0, idle: 0, blocked: 0, offline: 0, archived: 0, crew: crew.length, total: 0 }
  );
  return counts;
}

export function computeAggregateQuota(agents: BotAgent[], weeklyUsagePercent?: number): AggregateQuota {
  const totals = agents.reduce(
    (acc, agent) => {
      if (agent.status === 'archived') return acc;
      acc.used += agent.tokenQuota?.used ?? 0;
      acc.limit += agent.tokenQuota?.limit ?? 0;
      return acc;
    },
    { used: 0, limit: 0 }
  );
  return {
    ...totals,
    percentage: weeklyUsagePercent ?? (totals.limit > 0 ? (totals.used / totals.limit) * 100 : 0),
  };
}
