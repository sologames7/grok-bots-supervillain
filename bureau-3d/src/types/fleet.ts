export type BotStatus = 'active' | 'idle' | 'blocked' | 'offline';
export type HairStyle = 'short' | 'spiky' | 'bob' | 'bald' | 'ponytail';
export type Accessory = 'none' | 'glasses' | 'cap' | 'headset' | 'crown';
export type Expression = 'happy' | 'focused' | 'chill' | 'alert';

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
}

export interface FleetData {
  timestamp: string;
  agents: BotAgent[];
  weeklyUsagePercent?: number;
  source?: 'neon' | 'example';
}

export interface FleetCounts {
  active: number;
  idle: number;
  blocked: number;
  offline: number;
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
};

export function computeFleetCounts(agents: BotAgent[]): FleetCounts {
  return agents.reduce(
    (acc, agent) => {
      acc[agent.status]++;
      acc.total++;
      return acc;
    },
    { active: 0, idle: 0, blocked: 0, offline: 0, total: 0 }
  );
}

export function computeAggregateQuota(agents: BotAgent[], weeklyUsagePercent?: number): AggregateQuota {
  const totals = agents.reduce(
    (acc, agent) => {
      acc.used += agent.tokenQuota.used;
      acc.limit += agent.tokenQuota.limit;
      return acc;
    },
    { used: 0, limit: 0 }
  );
  return {
    ...totals,
    percentage: weeklyUsagePercent ?? (totals.limit > 0 ? (totals.used / totals.limit) * 100 : 0),
  };
}
