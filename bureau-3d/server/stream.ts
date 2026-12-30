import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  diffSnapshots,
  formatHeartbeat,
  formatSse,
  snapshotFromFleet,
  type FleetLike,
  type FleetSnapshot,
  type StreamEvent,
} from '../stream/schema.ts';

const HEARTBEAT_MS = 15000;
const POLL_MS = 1000;

export interface StreamHub {
  snapshot: () => FleetSnapshot;
  publishFleet: (fleet: FleetLike) => StreamEvent[];
  addClient: (req: IncomingMessage, res: ServerResponse, corsHeaders?: Record<string, string>) => void;
  clientCount: () => number;
  close: () => void;
}

export function loadExampleFleet(examplePath?: string): FleetLike {
  const resolved = examplePath ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data', 'fleet.example.json');
  try {
    return JSON.parse(fs.readFileSync(resolved, 'utf-8')) as FleetLike;
  } catch {
    return { timestamp: new Date().toISOString(), agents: [] };
  }
}

export function buildSnapshot(fleet: FleetLike, ts?: string): FleetSnapshot {
  return snapshotFromFleet(fleet, ts);
}

export function writeSnapshotResponse(
  res: ServerResponse,
  snapshot: FleetSnapshot,
  corsHeaders: Record<string, string> = {}
): void {
  res.writeHead(200, {
    ...corsHeaders,
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(snapshot));
}

export function createStreamHub(initialFleet: FleetLike, options?: { heartbeatMs?: number; pollMs?: number; readFleet?: () => FleetLike }): StreamHub {
  let snapshot = buildSnapshot(initialFleet);
  const clients = new Set<ServerResponse>();
  const heartbeatMs = options?.heartbeatMs ?? HEARTBEAT_MS;
  const pollMs = options?.pollMs ?? POLL_MS;

  const send = (res: ServerResponse, chunk: string) => {
    try {
      res.write(chunk);
    } catch {
      clients.delete(res);
    }
  };

  const broadcast = (chunk: string) => {
    for (const client of clients) send(client, chunk);
  };

  const publishFleet = (fleet: FleetLike): StreamEvent[] => {
    const next = buildSnapshot(fleet);
    const events = diffSnapshots(snapshot, next);
    snapshot = next;
    for (const event of events) {
      broadcast(formatSse('delta', event, `${event.botId}:${event.ts}:${event.type}`));
    }
    return events;
  };

  const heartbeat = setInterval(() => {
    broadcast(formatHeartbeat(new Date().toISOString()));
  }, heartbeatMs);
  heartbeat.unref?.();

  let poll: ReturnType<typeof setInterval> | null = null;
  if (options?.readFleet) {
    poll = setInterval(() => {
      try {
        publishFleet(options.readFleet!());
      } catch {
        // Keep the last snapshot if a poll fails.
      }
    }, pollMs);
    poll.unref?.();
  }

  return {
    snapshot: () => snapshot,
    publishFleet,
    clientCount: () => clients.size,
    addClient(req, res, corsHeaders = {}) {
      res.writeHead(200, {
        ...corsHeaders,
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      clients.add(res);
      send(res, formatSse('snapshot', snapshot));
      send(res, formatHeartbeat(new Date().toISOString()));
      req.on('close', () => {
        clients.delete(res);
      });
    },
    close() {
      clearInterval(heartbeat);
      if (poll) clearInterval(poll);
      for (const client of clients) {
        try {
          client.end();
        } catch {
          // Ignore already closed sockets.
        }
      }
      clients.clear();
    },
  };
}

export function handleSnapshotGet(
  req: IncomingMessage,
  res: ServerResponse,
  snapshot: FleetSnapshot,
  corsHeaders: Record<string, string> = {}
): boolean {
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname !== '/api/fleet/snapshot') return false;
  if (req.method !== 'GET') {
    res.writeHead(405, { ...corsHeaders, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return true;
  }
  writeSnapshotResponse(res, snapshot, corsHeaders);
  return true;
}
