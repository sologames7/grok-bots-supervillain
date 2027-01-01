export type FourmiStatus = 'working' | 'idle';

export interface FourmiBot {
  id: string;
  name: string;
  pole: string;
  status: FourmiStatus;
  verbe?: string;
  updated_at: string;
  groupe: boolean;
  nomSeul: boolean;
}

export interface FourmiliereEtat {
  generated_at: string;
  bots: FourmiBot[];
  exemple: boolean;
}

export interface FilLigne {
  at: string;
  text: string;
}

/** Hashes of the two labels that show a name and a time, never a verb. */
const NOM_SEUL = new Set([
  'c7406621ca7d301509a13fe975659fb647aa70ad85ec682ca0089ff776bce444',
  'ff5bb41cc788ab732e09809f327f15feba328be0dd1324ac51f0a4f1413278a5',
]);

const VERBE = /^[\p{L}][\p{L}'’ -]{0,22}$/u;

export function normalizeLabel(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export async function labelHash(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(normalizeLabel(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function isNomSeulHash(hash: string): boolean {
  return NOM_SEUL.has(hash);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Keep a short generic verb. Drop anything that looks like task content. */
export function genericVerb(value: unknown): string | undefined {
  const verbe = text(value);
  if (!verbe || !VERBE.test(verbe)) return undefined;
  return verbe;
}

export function parseFourmiliere(payload: unknown, exemple: boolean, nomSeul: Set<string> = NOM_SEUL): FourmiliereEtat | null {
  if (!payload || typeof payload !== 'object') return null;
  const raw = payload as { generated_at?: unknown; updated_at?: unknown; bots?: unknown };
  if (!Array.isArray(raw.bots)) return null;
  const bots: FourmiBot[] = [];
  for (const item of raw.bots) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const id = text(row.id);
    const name = text(row.name) || id;
    if (!id || !name) continue;
    const status: FourmiStatus = text(row.status).toLowerCase() === 'working' ? 'working' : 'idle';
    const hash = typeof row.nom_seul_hash === 'string' ? row.nom_seul_hash : '';
    const seul = row.nom_seul === true || (hash !== '' && nomSeul.has(hash));
    bots.push({
      id,
      name,
      pole: text(row.pole),
      status,
      verbe: seul ? undefined : genericVerb(row.verbe),
      updated_at: text(row.updated_at),
      groupe: row.groupe === true,
      nomSeul: seul,
    });
  }
  return {
    generated_at: text(raw.generated_at) || text(raw.updated_at),
    bots,
    exemple,
  };
}

export function visibleBots(bots: FourmiBot[], showGroups: boolean): FourmiBot[] {
  return bots
    .filter((bot) => showGroups || !bot.groupe)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'working' ? -1 : 1;
      return Date.parse(b.updated_at) - Date.parse(a.updated_at) || a.name.localeCompare(b.name, 'fr');
    });
}

export function activeCount(bots: FourmiBot[]): number {
  return bots.filter((bot) => !bot.groupe && bot.status === 'working').length;
}

export function syncPaused(generatedAt: string, now = Date.now()): boolean {
  const stamp = Date.parse(generatedAt);
  if (!Number.isFinite(stamp)) return true;
  return now - stamp > 3 * 60 * 1000;
}

export function ageLabel(iso: string, now = Date.now()): string {
  const stamp = Date.parse(iso);
  if (!Number.isFinite(stamp)) return 'heure inconnue';
  const seconds = Math.max(0, Math.round((now - stamp) / 1000));
  if (seconds < 60) return `il y a ${seconds} s`;
  return `il y a ${Math.floor(seconds / 60)} min`;
}

function clock(iso: string, now: Date): string {
  const stamp = Date.parse(iso);
  const date = Number.isFinite(stamp) ? new Date(stamp) : now;
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** State changes only. The line never includes task content. */
export function diffFil(previous: FourmiliereEtat | null, next: FourmiliereEtat, now = new Date()): FilLigne[] {
  if (!previous) return [];
  const before = new Map(previous.bots.map((bot) => [bot.id, bot]));
  const lines: FilLigne[] = [];
  for (const bot of next.bots) {
    if (bot.groupe) continue;
    const old = before.get(bot.id);
    if (!old || (old.status === bot.status && old.verbe === bot.verbe)) continue;
    const at = clock(bot.updated_at || next.generated_at, now);
    if (bot.nomSeul) {
      lines.push({ at, text: `${at} ${bot.name}` });
      continue;
    }
    if (bot.status === 'idle') lines.push({ at, text: `${at} ${bot.name} en pause` });
    else lines.push({ at, text: `${at} ${bot.name} ${bot.verbe || 'travaille'}…` });
  }
  return lines;
}
