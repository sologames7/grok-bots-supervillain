import { loadPublishedFleet } from './fleet-store.js';

const POLE_COLORS = new Set(['violet', 'blue', 'orange', 'cyan', 'red', 'yellow', 'green']);

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}

function mapStatus(status) {
  if (status === 'active' || status === 'working') return 'working';
  if (status === 'idle' || status === 'blocked' || status === 'offline') return status;
  return 'offline';
}

export function snapshotFromFleet(fleet) {
  const ts = typeof fleet?.timestamp === 'string' && fleet.timestamp ? fleet.timestamp : new Date().toISOString();
  const bots = (Array.isArray(fleet?.agents) ? fleet.agents : [])
    .filter((agent) => agent && typeof agent.id === 'string' && agent.status !== 'archived')
    .map((agent) => ({
      id: agent.id,
      label: cleanText(agent.label, 48) || agent.id,
      status: mapStatus(agent.status),
      task: cleanText(agent.currentTask, 140),
      thought: cleanText(agent.lastThought, 140),
      pole: cleanText(agent.pole, 48),
      color: typeof agent.color === 'string' && POLE_COLORS.has(agent.color) ? agent.color : null,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const dispatches = (Array.isArray(fleet?.dispatches) ? fleet.dispatches : [])
    .filter((item) => item && typeof item.from === 'string' && typeof item.to === 'string' && item.from !== item.to)
    .map((item) => {
      const dispatchTs = typeof item.ts === 'string' && item.ts ? item.ts : ts;
      return {
        id: typeof item.id === 'string' && item.id ? item.id : `${item.from}->${item.to}@${dispatchTs}`,
        from: item.from,
        to: item.to,
        task: cleanText(item.task, 140),
        ts: dispatchTs,
      };
    });

  return { version: 1, ts, bots, dispatches };
}

export async function loadPublishedSnapshot() {
  const { fleet } = await loadPublishedFleet();
  return snapshotFromFleet(fleet);
}

export function formatSse(event, data) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}
