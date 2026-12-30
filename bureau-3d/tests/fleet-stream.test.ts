import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyEvent,
  applyEvents,
  cleanThought,
  diffSnapshots,
  emptySnapshot,
  formatHeartbeat,
  formatSse,
  parseNdjson,
  snapshotFromFleet,
  type FleetSnapshot,
  type StreamEvent,
} from '../stream/schema';
import { buildSnapshot, createStreamHub } from '../server/stream';
import type { FleetData } from '../src/types/fleet';

const example = JSON.parse(
  readFileSync(resolve(__dirname, '../public/data/fleet.example.json'), 'utf8')
) as FleetData;

function snapshotWithBot(): FleetSnapshot {
  return snapshotFromFleet({
    timestamp: '2026-12-28T19:00:00Z',
    agents: [
      {
        id: 'Bot_A',
        label: 'Bot A',
        status: 'idle',
        currentTask: null,
        lastThought: 'Waiting',
        pole: 'Atelier',
        color: 'violet',
      },
    ],
  });
}

describe('applyEvent', () => {
  it('applies status, task, and thought in order', () => {
    const start = snapshotWithBot();
    const events: StreamEvent[] = [
      { type: 'status', botId: 'Bot_A', ts: '2026-12-28T19:01:00Z', payload: { status: 'working' } },
      { type: 'task', botId: 'Bot_A', ts: '2026-12-28T19:01:01Z', payload: { task: 'Index files' } },
      { type: 'thought', botId: 'Bot_A', ts: '2026-12-28T19:01:02Z', payload: { thought: 'Scanning shelves' } },
    ];
    const next = applyEvents(start, events);
    expect(next.bots[0]?.status).toBe('working');
    expect(next.bots[0]?.task).toBe('Index files');
    expect(next.bots[0]?.thought).toBe('Scanning shelves');
    expect(next.ts).toBe('2026-12-28T19:01:02Z');
  });

  it('ignores a duplicate (botId, ts, type) and stays idempotent', () => {
    const start = snapshotWithBot();
    const event: StreamEvent = {
      type: 'status',
      botId: 'Bot_A',
      ts: '2026-12-28T19:02:00Z',
      payload: { status: 'blocked' },
    };
    const once = applyEvent(start, event);
    const twice = applyEvent(once, event);
    expect(once.bots[0]?.status).toBe('blocked');
    expect(twice).toEqual(once);
    const later = applyEvent(twice, {
      type: 'status',
      botId: 'Bot_A',
      ts: '2026-12-28T19:03:00Z',
      payload: { status: 'idle' },
    });
    const replay = applyEvent(later, event);
    expect(replay.bots[0]?.status).toBe('idle');
  });

  it('truncates cleaned thoughts to 140 characters', () => {
    const dirty = `  Hello\nworld\t${'x'.repeat(160)}  `;
    expect(cleanThought(dirty)?.length).toBe(140);
    const next = applyEvent(snapshotWithBot(), {
      type: 'thought',
      botId: 'Bot_A',
      ts: '2026-12-28T19:04:00Z',
      payload: { thought: dirty },
    });
    expect(next.bots[0]?.thought).toHaveLength(140);
    expect(next.bots[0]?.thought?.includes('\n')).toBe(false);
  });

  it('records a dispatch from one bot to another', () => {
    const start = snapshotFromFleet(example);
    const next = applyEvent(start, {
      type: 'dispatch',
      botId: 'Bot_02',
      ts: '2026-12-28T19:05:00Z',
      payload: { from: 'Bot_02', to: 'Bot_03', task: 'Pass the watch' },
    });
    expect(next.dispatches.some((dispatch) => dispatch.from === 'Bot_02' && dispatch.to === 'Bot_03')).toBe(true);
  });
});

describe('SSE format and adapter', () => {
  it('formats named SSE frames and heartbeats', () => {
    const frame = formatSse('delta', { type: 'status', botId: 'Bot_A', ts: '2026-12-28T19:00:00Z', payload: { status: 'idle' } }, 'Bot_A:1');
    expect(frame).toContain('id: Bot_A:1\n');
    expect(frame).toContain('event: delta\n');
    expect(frame.endsWith('\n\n')).toBe(true);
    expect(formatHeartbeat('2026-12-28T19:00:00Z')).toContain('event: heartbeat\n');
  });

  it('builds a snapshot from the example fleet and maps active to working', () => {
    const snapshot = buildSnapshot(example);
    expect(snapshot.version).toBe(1);
    expect(snapshot.bots.some((bot) => bot.id === 'Bot_16')).toBe(false);
    expect(snapshot.bots.find((bot) => bot.id === 'Bot_01')?.status).toBe('working');
    expect(snapshot.bots.find((bot) => bot.id === 'Bot_02')?.status).toBe('idle');
    expect(snapshot.dispatches[0]?.from).toBe('Bot_01');
    expect(snapshot.bots.every((bot) => (bot.thought ?? '').length <= 140)).toBe(true);
  });

  it('diffs two snapshots into delta events and parses NDJSON', () => {
    const previous = snapshotWithBot();
    const next = applyEvent(previous, {
      type: 'status',
      botId: 'Bot_A',
      ts: '2026-12-28T19:06:00Z',
      payload: { status: 'working' },
    });
    const events = diffSnapshots(previous, next);
    expect(events.some((event) => event.type === 'status' && event.payload.status === 'working')).toBe(true);
    const parsed = parseNdjson(`${JSON.stringify(events[0])}\n`);
    expect(parsed).toHaveLength(1);
  });

  it('publishes snapshot and delta frames through the stream hub', async () => {
    const hub = createStreamHub(example, { heartbeatMs: 60_000 });
    const chunks: string[] = [];
    const req = { on: () => undefined } as unknown as import('node:http').IncomingMessage;
    const res = {
      writeHead() {},
      write(chunk: string) {
        chunks.push(chunk);
        return true;
      },
    } as unknown as import('node:http').ServerResponse;

    hub.addClient(req, res);
    expect(chunks.join('')).toContain('event: snapshot');
    hub.publishFleet({
      ...example,
      timestamp: '2026-12-28T19:07:00Z',
      agents: example.agents.map((agent) => (agent.id === 'Bot_02' ? { ...agent, status: 'active', lastThought: 'Now working' } : agent)),
    });
    expect(chunks.join('')).toContain('event: delta');
    expect(hub.snapshot().bots.find((bot) => bot.id === 'Bot_02')?.status).toBe('working');
    hub.close();
  });
});

describe('empty snapshot', () => {
  it('starts from a deterministic empty state', () => {
    expect(emptySnapshot().bots).toEqual([]);
  });
});
