import type { FleetData, BotAgent } from '@/types';

const DEFAULT_FLEET_URL = '/data/fleet.example.json';
const API_BASE = '/api';

export async function fetchFleetData(url?: string): Promise<FleetData> {
  const fleetUrl = url || import.meta.env.VITE_FLEET_DATA_URL || DEFAULT_FLEET_URL;

  try {
    const response = await fetch(fleetUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    console.warn(`Fleet data fetch failed from ${fleetUrl}, using fallback`);
    const fallbackResponse = await fetch(DEFAULT_FLEET_URL);
    return await fallbackResponse.json();
  }
}

export async function dispatchTask(agentId: string, task: string): Promise<BotAgent | null> {
  try {
    const response = await fetch(`${API_BASE}/dispatch`, {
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

export function createEventSource(onMessage: (data: FleetData) => void): EventSource | null {
  try {
    const eventSource = new EventSource(`${API_BASE}/events`);

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        onMessage(data);
      } catch {
        console.warn('Invalid SSE message');
      }
    };

    eventSource.onerror = () => {
      console.warn('SSE connection failed, falling back to polling');
      eventSource.close();
    };

    return eventSource;
  } catch {
    return null;
  }
}
