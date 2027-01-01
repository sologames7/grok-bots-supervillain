export type FlotteStatus = 'working' | 'idle' | 'blocked' | 'waiting_owner';

export interface FlotteBot {
  id: string;
  name: string;
  pole: string;
  status: FlotteStatus;
  task?: string;
  updated_at: string;
}

export interface FlotteProjet {
  id: string;
  nom: string;
  termine_le?: string;
}

export interface FlotteEtat {
  bots: FlotteBot[];
  projets_en_cours: FlotteProjet[];
  projets_termines: FlotteProjet[];
  source: 'qg' | 'snapshot' | 'example';
  projetsExemple: boolean;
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
  const projets = readProjets(payload);
  return {
    bots,
    projets_en_cours: projets?.enCours ?? [],
    projets_termines: projets?.termines ?? [],
    source,
    projetsExemple: projets === null,
  };
}

function readProjets(payload: object): { enCours: FlotteProjet[]; termines: FlotteProjet[] } | null {
  const raw = payload as { projets_en_cours?: unknown; projets_termines?: unknown };
  if (!Array.isArray(raw.projets_en_cours) && !Array.isArray(raw.projets_termines)) return null;
  return {
    enCours: parseProjets(raw.projets_en_cours),
    termines: parseProjets(raw.projets_termines),
  };
}

function parseProjets(value: unknown): FlotteProjet[] {
  if (!Array.isArray(value)) return [];
  const projets: FlotteProjet[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const id = text(row.id);
    const nom = text(row.nom) || text(row.name);
    if (!id || !nom) continue;
    const termine = text(row.termine_le);
    projets.push(termine ? { id, nom, termine_le: termine } : { id, nom });
  }
  return projets;
}

export function exampleProjets(): Pick<FlotteEtat, 'projets_en_cours' | 'projets_termines'> {
  return {
    projets_en_cours: [
      { id: 'projet-a', nom: 'Projet A' },
      { id: 'projet-b', nom: 'Projet B' },
    ],
    projets_termines: [{ id: 'projet-c', nom: 'Projet C', termine_le: '2026-01-01T00:00:00Z' }],
  };
}

/** Projects that left the hold and arrived on the deck since the previous poll. */
export function finishedSince(previous: FlotteEtat | null, next: FlotteEtat): FlotteProjet[] {
  if (!previous) return [];
  const wasOpen = new Set(previous.projets_en_cours.map((projet) => projet.id));
  const alreadyDone = new Set(previous.projets_termines.map((projet) => projet.id));
  return next.projets_termines.filter((projet) => wasOpen.has(projet.id) && !alreadyDone.has(projet.id));
}

export function pontNickel(etat: Pick<FlotteEtat, 'projets_en_cours'>): boolean {
  return etat.projets_en_cours.length === 0;
}

export function exampleFlotteEtat(now = '2026-01-01T00:00:00Z'): FlotteEtat {
  return {
    source: 'example',
    projetsExemple: true,
    ...exampleProjets(),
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
