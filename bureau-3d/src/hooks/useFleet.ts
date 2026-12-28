import type { BotAgent, FleetData, FleetCounts, AggregateQuota } from '@/types';
import { computeFleetCounts, computeAggregateQuota } from '@/types';
import { fetchFleetData, dispatchTask, createEventSource } from '@/utils/api';

const POLL_INTERVAL = Number(import.meta.env.VITE_POLL_INTERVAL_MS) || 5000;

export interface UseFleetReturn {
  agents: BotAgent[];
  counts: FleetCounts;
  aggregateQuota: AggregateQuota;
  selectedAgent: BotAgent | null;
  selectAgent: (id: string | null) => void;
  dispatch: (agentId: string, task: string) => Promise<boolean>;
  refresh: () => Promise<void>;
  isLoading: boolean;
}

export function createFleetStore(): UseFleetReturn {
  let agents: BotAgent[] = [];
  let selectedId: string | null = null;
  let isLoading = true;
  let eventSource: EventSource | null = null;
  const listeners = new Set<() => void>();

  const notify = () => listeners.forEach((fn) => fn());

  const updateAgents = (newAgents: BotAgent[]) => {
    agents = newAgents;
    notify();
  };

  const refresh = async () => {
    isLoading = true;
    notify();
    try {
      const data = await fetchFleetData();
      updateAgents(data.agents);
    } catch (error) {
      console.error('Failed to fetch fleet data:', error);
    } finally {
      isLoading = false;
      notify();
    }
  };

  const selectAgent = (id: string | null) => {
    selectedId = id;
    notify();
  };

  const dispatch = async (agentId: string, task: string): Promise<boolean> => {
    const result = await dispatchTask(agentId, task);
    if (result) {
      agents = agents.map((a) => (a.id === agentId ? result : a));
      notify();
      return true;
    }
    agents = agents.map((a) =>
      a.id === agentId
        ? { ...a, status: 'active' as const, currentTask: task, lastThought: 'Task assigned locally' }
        : a
    );
    notify();
    return true;
  };

  eventSource = createEventSource((data: FleetData) => {
    updateAgents(data.agents);
    isLoading = false;
  });

  if (!eventSource) {
    refresh();
    setInterval(refresh, POLL_INTERVAL);
  }

  return {
    get agents() {
      return agents;
    },
    get counts() {
      return computeFleetCounts(agents);
    },
    get aggregateQuota() {
      return computeAggregateQuota(agents);
    },
    get selectedAgent() {
      return agents.find((a) => a.id === selectedId) || null;
    },
    get isLoading() {
      return isLoading;
    },
    selectAgent,
    dispatch,
    refresh,
  };
}
