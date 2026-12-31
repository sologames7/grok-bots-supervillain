/**
 * Board colours for the existing fleet statuses.
 *
 * fleet_state uses active, idle, blocked, offline, archived.
 * The live stream uses working, idle, blocked, offline.
 *
 * moving  (green):  active, working — the bot is doing work
 * waiting (orange): idle, offline — the bot is waiting
 * blocked (red):    blocked, waiting_owner, awaiting_owner, owner
 *                   — blocked, or waiting on the owner
 *
 * archived bots stay off the board.
 */
export type BoardTone = 'moving' | 'waiting' | 'blocked';

const MOVING = new Set(['active', 'working']);
const WAITING = new Set(['idle', 'offline']);
const BLOCKED = new Set(['blocked', 'waiting_owner', 'awaiting_owner', 'owner']);

export function mapBoardTone(status: unknown): BoardTone {
  const value = typeof status === 'string' ? status.trim().toLowerCase() : '';
  if (MOVING.has(value)) return 'moving';
  if (BLOCKED.has(value)) return 'blocked';
  if (WAITING.has(value)) return 'waiting';
  return 'waiting';
}

export function boardToneLabel(tone: BoardTone): string {
  if (tone === 'moving') return 'En cours';
  if (tone === 'blocked') return 'Bloqué';
  return 'En attente';
}

export function worstTone(tones: BoardTone[]): BoardTone {
  if (tones.includes('blocked')) return 'blocked';
  if (tones.includes('waiting')) return 'waiting';
  return 'moving';
}

/** Beep and flash only when pending decisions rise above the previous count. */
export function shouldAlertPending(previous: number | null, next: number): boolean {
  if (previous === null) return false;
  if (!Number.isFinite(next) || next <= 0) return false;
  return next > previous;
}
