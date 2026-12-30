export const STREAM_VERSION = 1;
export const THOUGHT_MAX_LENGTH = 140;
export const TASK_MAX_LENGTH = 140;
export const LABEL_MAX_LENGTH = 48;
export const POLE_MAX_LENGTH = 48;

export const STREAM_STATUSES = ['idle', 'working', 'blocked', 'offline'] as const;
export type StreamStatus = (typeof STREAM_STATUSES)[number];

export const STREAM_EVENT_TYPES = ['status', 'task', 'thought', 'dispatch'] as const;
export type StreamEventType = (typeof STREAM_EVENT_TYPES)[number];

export const POLE_HEX: Record<string, string> = {
  violet: '#8b5cf6',
  blue: '#3b82f6',
  orange: '#f97316',
  cyan: '#06b6d4',
  red: '#ef4444',
  yellow: '#eab308',
  green: '#22c55e',
};

export interface StreamBot {
  id: string;
  label: string;
  status: StreamStatus;
  task: string | null;
  thought: string | null;
  pole: string | null;
  color: string | null;
}

export interface StreamDispatch {
  id: string;
  from: string;
  to: string;
  task: string | null;
  ts: string;
}

export interface FleetSnapshot {
  version: number;
  ts: string;
  bots: StreamBot[];
  dispatches: StreamDispatch[];
}

export interface StreamEvent {
  type: StreamEventType;
  botId: string;
  ts: string;
  payload: Record<string, unknown>;
}

export interface FleetLikeAgent {
  id?: unknown;
  label?: unknown;
  status?: unknown;
  currentTask?: unknown;
  lastThought?: unknown;
  pole?: unknown;
  color?: unknown;
}

export interface FleetLikeDispatch {
  id?: unknown;
  from?: unknown;
  to?: unknown;
  task?: unknown;
  ts?: unknown;
}

export interface FleetLike {
  timestamp?: unknown;
  agents?: unknown;
  dispatches?: unknown;
}

const STATUS_SET = new Set<string>(STREAM_STATUSES);
const EVENT_TYPE_SET = new Set<string>(STREAM_EVENT_TYPES);
const BOT_ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;

export function isStreamStatus(value: unknown): value is StreamStatus {
  return typeof value === 'string' && STATUS_SET.has(value);
}

export function isStreamEventType(value: unknown): value is StreamEventType {
  return typeof value === 'string' && EVENT_TYPE_SET.has(value);
}

export function isBotId(value: unknown): value is string {
  return typeof value === 'string' && BOT_ID_RE.test(value);
}

export function mapFleetStatus(status: unknown): StreamStatus {
  if (status === 'active' || status === 'working') return 'working';
  if (status === 'idle' || status === 'blocked' || status === 'offline') return status;
  return 'offline';
}

export function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}

export function cleanThought(value: unknown): string | null {
  return cleanText(value, THOUGHT_MAX_LENGTH);
}

export function cleanTask(value: unknown): string | null {
  return cleanText(value, TASK_MAX_LENGTH);
}

export function eventKey(event: Pick<StreamEvent, 'botId' | 'ts' | 'type'>): string {
  return `${event.botId}\t${event.ts}\t${event.type}`;
}

export function dispatchId(from: string, to: string, ts: string): string {
  return `${from}->${to}@${ts}`;
}

export function emptySnapshot(ts = '1970-01-01T00:00:00.000Z'): FleetSnapshot {
  return { version: STREAM_VERSION, ts, bots: [], dispatches: [] };
}

const APPLIED = new WeakMap<FleetSnapshot, Set<string>>();

export function cloneSnapshot(snapshot: FleetSnapshot): FleetSnapshot {
  const next: FleetSnapshot = {
    version: snapshot.version,
    ts: snapshot.ts,
    bots: snapshot.bots.map((bot) => ({ ...bot })),
    dispatches: snapshot.dispatches.map((dispatch) => ({ ...dispatch })),
  };
  const keys = APPLIED.get(snapshot);
  if (keys) APPLIED.set(next, new Set(keys));
  return next;
}

function laterTs(current: string, next: string): string {
  return next > current ? next : current;
}

function findBot(snapshot: FleetSnapshot, botId: string): StreamBot | undefined {
  return snapshot.bots.find((bot) => bot.id === botId);
}

function ensureBot(snapshot: FleetSnapshot, botId: string): StreamBot {
  const existing = findBot(snapshot, botId);
  if (existing) return existing;
  const created: StreamBot = {
    id: botId,
    label: botId,
    status: 'offline',
    task: null,
    thought: null,
    pole: null,
    color: null,
  };
  snapshot.bots.push(created);
  snapshot.bots.sort((a, b) => a.id.localeCompare(b.id));
  return created;
}

export function normalizeEvent(value: unknown): StreamEvent | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (!isStreamEventType(input.type) || !isBotId(input.botId) || typeof input.ts !== 'string' || !input.ts.trim()) {
    return null;
  }
  const payload = input.payload && typeof input.payload === 'object' && !Array.isArray(input.payload)
    ? { ...(input.payload as Record<string, unknown>) }
    : {};
  return {
    type: input.type,
    botId: input.botId,
    ts: input.ts.trim(),
    payload,
  };
}

export function applyEvent(snapshot: FleetSnapshot, event: StreamEvent): FleetSnapshot {
  const normalized = normalizeEvent(event);
  if (!normalized) return cloneSnapshot(snapshot);

  const next = cloneSnapshot(snapshot);
  const key = eventKey(normalized);
  if (appliedKeys(next).has(key)) return next;

  if (normalized.type === 'status') {
    const bot = ensureBot(next, normalized.botId);
    bot.status = mapFleetStatus(normalized.payload.status);
  } else if (normalized.type === 'task') {
    const bot = ensureBot(next, normalized.botId);
    bot.task = cleanTask(normalized.payload.task ?? normalized.payload.currentTask ?? null);
  } else if (normalized.type === 'thought') {
    const bot = ensureBot(next, normalized.botId);
    bot.thought = cleanThought(normalized.payload.thought ?? normalized.payload.lastThought ?? null);
  } else if (normalized.type === 'dispatch') {
    const from = isBotId(normalized.payload.from) ? normalized.payload.from : normalized.botId;
    const to = isBotId(normalized.payload.to) ? normalized.payload.to : null;
    if (to && from !== to) {
      const id = typeof normalized.payload.id === 'string' && normalized.payload.id.trim()
        ? normalized.payload.id.trim().slice(0, 96)
        : dispatchId(from, to, normalized.ts);
      if (!next.dispatches.some((dispatch) => dispatch.id === id)) {
        next.dispatches.push({
          id,
          from,
          to,
          task: cleanTask(normalized.payload.task ?? null),
          ts: normalized.ts,
        });
        next.dispatches.sort((a, b) => a.ts.localeCompare(b.ts) || a.id.localeCompare(b.id));
      }
    }
  }

  next.ts = laterTs(next.ts, normalized.ts);
  rememberKey(next, key);
  return next;
}

function appliedKeys(snapshot: FleetSnapshot): Set<string> {
  return APPLIED.get(snapshot) ?? new Set();
}

function rememberKey(snapshot: FleetSnapshot, key: string): void {
  const keys = new Set(appliedKeys(snapshot));
  keys.add(key);
  APPLIED.set(snapshot, keys);
}

export function applyEvents(snapshot: FleetSnapshot, events: StreamEvent[]): FleetSnapshot {
  return events.reduce((current, event) => applyEvent(current, event), cloneSnapshot(snapshot));
}

export function snapshotFromFleet(fleet: FleetLike, ts?: string): FleetSnapshot {
  const stamp = typeof ts === 'string' && ts
    ? ts
    : typeof fleet.timestamp === 'string' && fleet.timestamp
      ? fleet.timestamp
      : new Date().toISOString();

  const agents = Array.isArray(fleet.agents) ? fleet.agents : [];
  const bots: StreamBot[] = [];

  for (const raw of agents) {
    if (!raw || typeof raw !== 'object') continue;
    const agent = raw as FleetLikeAgent;
    if (!isBotId(agent.id)) continue;
    if (agent.status === 'archived') continue;
    const color = typeof agent.color === 'string' && POLE_HEX[agent.color] ? agent.color : null;
    bots.push({
      id: agent.id,
      label: cleanText(agent.label, LABEL_MAX_LENGTH) ?? agent.id,
      status: mapFleetStatus(agent.status),
      task: cleanTask(agent.currentTask),
      thought: cleanThought(agent.lastThought),
      pole: cleanText(agent.pole, POLE_MAX_LENGTH),
      color,
    });
  }

  bots.sort((a, b) => a.id.localeCompare(b.id));

  const dispatches: StreamDispatch[] = [];
  const rawDispatches = Array.isArray(fleet.dispatches) ? fleet.dispatches : [];
  for (const raw of rawDispatches) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as FleetLikeDispatch;
    if (!isBotId(item.from) || !isBotId(item.to) || item.from === item.to) continue;
    const dispatchTs = typeof item.ts === 'string' && item.ts.trim() ? item.ts.trim() : stamp;
    const id = typeof item.id === 'string' && item.id.trim()
      ? item.id.trim().slice(0, 96)
      : dispatchId(item.from, item.to, dispatchTs);
    if (dispatches.some((dispatch) => dispatch.id === id)) continue;
    dispatches.push({
      id,
      from: item.from,
      to: item.to,
      task: cleanTask(item.task),
      ts: dispatchTs,
    });
  }
  dispatches.sort((a, b) => a.ts.localeCompare(b.ts) || a.id.localeCompare(b.id));

  return { version: STREAM_VERSION, ts: stamp, bots, dispatches };
}

export function diffSnapshots(previous: FleetSnapshot | null, next: FleetSnapshot): StreamEvent[] {
  const events: StreamEvent[] = [];
  const prevBots = new Map((previous?.bots ?? []).map((bot) => [bot.id, bot]));

  for (const bot of next.bots) {
    const before = prevBots.get(bot.id);
    if (!before || before.status !== bot.status) {
      events.push({ type: 'status', botId: bot.id, ts: next.ts, payload: { status: bot.status } });
    }
    if (!before || before.task !== bot.task) {
      events.push({ type: 'task', botId: bot.id, ts: next.ts, payload: { task: bot.task } });
    }
    if (!before || before.thought !== bot.thought) {
      events.push({ type: 'thought', botId: bot.id, ts: next.ts, payload: { thought: bot.thought } });
    }
  }

  const prevDispatchIds = new Set((previous?.dispatches ?? []).map((dispatch) => dispatch.id));
  for (const dispatch of next.dispatches) {
    if (prevDispatchIds.has(dispatch.id)) continue;
    events.push({
      type: 'dispatch',
      botId: dispatch.from,
      ts: dispatch.ts || next.ts,
      payload: { id: dispatch.id, from: dispatch.from, to: dispatch.to, task: dispatch.task },
    });
  }

  return events;
}

export function formatSse(event: string, data: unknown, id?: string): string {
  const lines = [];
  if (id) lines.push(`id: ${id}`);
  lines.push(`event: ${event}`);
  lines.push(`data: ${JSON.stringify(data)}`);
  return `${lines.join('\n')}\n\n`;
}

export function formatHeartbeat(ts: string): string {
  return formatSse('heartbeat', { ts });
}

export function parseNdjson(text: string): StreamEvent[] {
  const events: StreamEvent[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const event = normalizeEvent(JSON.parse(trimmed));
      if (event) events.push(event);
    } catch {
      // Skip malformed NDJSON lines.
    }
  }
  return events;
}

export function serializeNdjson(events: StreamEvent[]): string {
  return events.map((event) => JSON.stringify(event)).join('\n') + (events.length ? '\n' : '');
}

export function poleHex(color: string | null | undefined): string {
  if (color && POLE_HEX[color]) return POLE_HEX[color];
  return '#94a3b8';
}

export function emissiveIntensity(status: StreamStatus): number {
  if (status === 'working') return 1.35;
  if (status === 'idle') return 0.35;
  if (status === 'blocked') return 0.95;
  return 0.05;
}
