export type FlotteStatus = 'working' | 'idle' | 'blocked' | 'waiting_owner';

export interface FlotteBot {
  id: string;
  name: string;
  pole: string;
  status: FlotteStatus;
  task?: string;
  updated_at: string;
}

export interface FlotteEtat {
  bots: FlotteBot[];
  source: 'qg' | 'snapshot' | 'example';
}

const WORKING = new Set(['working', 'active', 'busy', 'running']);
const IDLE = new Set(['idle', 'offline', 'resting']);
const BLOCKED = new Set(['blocked', 'error', 'failed']);
const WAITING = new Set(['waiting_owner', 'awaiting_owner', 'owner', 'waiting']);

/** One mapping for QG statuses, stream statuses, and the older fleet file. */
export function mapFlotteStatus(status: unknown): FlotteStatus {
  const value = typeof status === 'string' ? status.trim().toLowerCase() : '';
  if (WORKING.has(value)) return 'working';
  if (BLOCKED.has(value)) return 'blocked';
  if (WAITING.has(value)) return 'waiting_owner';
  if (IDLE.has(value)) return 'idle';
  return 'idle';
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function normalizeFlotteEtat(payload: unknown, source: FlotteEtat['source']): FlotteEtat | null {
  if (!payload || typeof payload !== 'object') return null;
  const raw = payload as { bots?: unknown; agents?: unknown };
  const list = Array.isArray(raw.bots) ? raw.bots : Array.isArray(raw.agents) ? raw.agents : null;
  if (!list) return null;
  const bots: FlotteBot[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const id = text(row.id);
    if (!id) continue;
    const status = text(row.status).toLowerCase();
    if (status === 'archived') continue;
    bots.push({
      id,
      name: text(row.name) || text(row.label) || id,
      pole: text(row.pole),
      status: mapFlotteStatus(row.status),
      task: text(row.task) || text(row.currentTask) || undefined,
      updated_at: text(row.updated_at) || text(row.ts) || '',
    });
  }
  return { bots, source };
}

export function exampleFlotteEtat(now = '2026-01-01T00:00:00Z'): FlotteEtat {
  return {
    source: 'example',
    bots: [
      { id: 'Bot_01', name: 'Bot 01', pole: 'Création', status: 'working', task: 'Lot exemple', updated_at: now },
      { id: 'Bot_02', name: 'Bot 02', pole: 'Création', status: 'idle', updated_at: now },
      { id: 'Bot_03', name: 'Bot 03', pole: 'Vision', status: 'waiting_owner', task: 'Décision exemple', updated_at: now },
      { id: 'Bot_04', name: 'Bot 04', pole: 'Machines', status: 'blocked', task: 'Blocage exemple', updated_at: now },
    ],
  };
}

export function pollDelay(failures: number, baseMs = 12000, maxMs = 45000): number {
  const step = Math.max(0, Math.floor(failures));
  return Math.min(maxMs, baseMs * 2 ** Math.min(step, 3));
}
