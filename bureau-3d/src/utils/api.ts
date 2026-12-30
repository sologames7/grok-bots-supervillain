import type { FleetData, BotAgent } from '@/types';

const FLEET_API_URL = '/api/fleet';
const FLEET_STREAM_URL = '/api/fleet/stream';
const FALLBACK_FLEET_URL = '/data/fleet.example.json';

export async function fetchFleetData(): Promise<FleetData> {
  try {
    const response = await fetch(FLEET_API_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) throw new Error('Fleet API returned a non-JSON response');
    const data = await response.json();
    if (!data || !Array.isArray(data.agents)) throw new Error('Fleet API returned an invalid payload');
    return data;
  } catch (error) {
    console.warn('Fleet API unavailable, using static fallback');
    try {
      const fallbackResponse = await fetch(FALLBACK_FLEET_URL, { cache: 'no-store' });
      const data = await fallbackResponse.json();
      return { ...data, crew: data.crew ?? [], source: 'example' };
    } catch {
      return { timestamp: new Date().toISOString(), agents: [], crew: [], source: 'example' };
    }
  }
}

export async function dispatchTask(agentId: string, task: string): Promise<BotAgent | null> {
  try {
    const response = await fetch(`${FLEET_API_URL}/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId, task }),
    });

    if (!response.ok) {
      console.warn(`Dispatch failed: HTTP ${response.status}`);
      return null;
    }

    return await response.json();
  } catch (error) {
    console.warn('Dispatch API unavailable, simulating locally');
    return null;
  }
}

export async function updateAgent(
  agentId: string,
  updates: Partial<Pick<BotAgent, 'bio' | 'position' | 'mii'>>
): Promise<BotAgent | null> {
  try {
    const response = await fetch(`${FLEET_API_URL}/agent/${encodeURIComponent(agentId)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });

    if (!response.ok) {
      console.warn(`Update failed: HTTP ${response.status}`);
      return null;
    }

    return await response.json();
  } catch (error) {
    console.warn('Update API unavailable');
    return null;
  }
}

export function createEventSource(onMessage: (data: FleetData) => void): EventSource | null {
  try {
    const eventSource = new EventSource(FLEET_STREAM_URL);

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (!data || !Array.isArray(data.agents)) return;
        onMessage(data);
      } catch {
        console.warn('Invalid SSE message');
      }
    };

    eventSource.onerror = () => {
      console.warn('SSE connection error, will retry...');
    };

    return eventSource;
  } catch {
    return null;
  }
}

export function getModelUrl(): string {
  return '/api/model/current.glb';
}

export function getFallbackModelUrl(): string {
  return '/models/hq-base.glb';
}
