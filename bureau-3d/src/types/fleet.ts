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

export interface AgentExploit {
  date: string;
  tache: string;
}

export interface AgentBio {
  base: string[];
  exploits: AgentExploit[];
}

export function isAgentBio(value: unknown): value is AgentBio {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function bioBaseLines(bio: BotAgent['bio']): string[] {
  if (typeof bio === 'string') return bio.trim() ? [bio.trim()] : [];
  if (!isAgentBio(bio) || !Array.isArray(bio.base)) return [];
  return bio.base.filter((line) => typeof line === 'string' && line.trim()).map((line) => line.trim());
}

export function bioExploits(bio: BotAgent['bio']): AgentExploit[] {
  if (!isAgentBio(bio) || !Array.isArray(bio.exploits)) return [];
  return bio.exploits
    .filter((exploit) => exploit && typeof exploit.date === 'string' && typeof exploit.tache === 'string')
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.tache.localeCompare(a.tache));
}

export function teamExploitCount(agents: BotAgent[]): number {
  return agents.reduce((total, agent) => total + bioExploits(agent.bio).length, 0);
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
  about?: string;
  bio?: string | AgentBio;
  position?: [number, number, number];
  mii?: MiiAppearance;
  usageShare?: number;
  group?: string;
  room?: AgentRoom;
  pole?: string;
  color?: PoleColor;
  cradle?: boolean;
  isNew?: boolean;
  createdAt?: string;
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

export function isFreshBot(agent: Pick<BotAgent, 'isNew' | 'createdAt'>, now = Date.now()): boolean {
  if (agent.isNew === true) return true;
  if (typeof agent.createdAt !== 'string' || !agent.createdAt) return false;
  const created = Date.parse(agent.createdAt);
  return Number.isFinite(created) && now - created >= 0 && now - created < 24 * 60 * 60 * 1000;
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
    about: typeof agent.about === 'string' && agent.about.trim() ? agent.about.trim().slice(0, 400) : undefined,
    bio: normalizeBio(agent.bio),
    cradle: agent.cradle === true ? true : undefined,
    isNew: agent.isNew === true ? true : undefined,
    createdAt: typeof agent.createdAt === 'string' && agent.createdAt.trim() ? agent.createdAt.trim().slice(0, 40) : undefined,
  };
}

function normalizeBio(bio: BotAgent['bio']): BotAgent['bio'] {
  if (typeof bio === 'string') return bio;
  if (!isAgentBio(bio)) return undefined;
  const base = Array.isArray(bio.base)
    ? bio.base.filter((line) => typeof line === 'string').map((line) => line.trim()).filter(Boolean).slice(0, 12)
    : [];
  const exploits = Array.isArray(bio.exploits)
    ? bio.exploits
        .filter((exploit) => exploit && typeof exploit.date === 'string' && typeof exploit.tache === 'string')
        .map((exploit) => ({ date: exploit.date, tache: exploit.tache.trim() }))
        .filter((exploit) => /^\d{4}-\d{2}-\d{2}$/.test(exploit.date) && exploit.tache)
    : [];
  return { base, exploits };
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
