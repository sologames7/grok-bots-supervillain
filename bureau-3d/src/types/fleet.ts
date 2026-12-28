export type BotStatus = 'active' | 'idle' | 'blocked' | 'offline';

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
}

export interface FleetData {
  timestamp: string;
  agents: BotAgent[];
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

export function computeAggregateQuota(agents: BotAgent[]): AggregateQuota {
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
    percentage: totals.limit > 0 ? (totals.used / totals.limit) * 100 : 0,
  };
}
