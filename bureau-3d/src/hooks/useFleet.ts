import type { BotAgent, CrewMember, FleetData, FleetCounts, AggregateQuota } from '@/types';
import { computeFleetCounts, computeAggregateQuota, normalizeFleet } from '@/types';
import { fetchFleetData, dispatchTask, createEventSource } from '@/utils/api';

export interface UseFleetReturn {
  agents: BotAgent[];
  crew: CrewMember[];
  counts: FleetCounts;
  aggregateQuota: AggregateQuota;
  source: 'neon' | 'example';
  selectedAgent: BotAgent | null;
  selectAgent: (id: string | null) => void;
  setAgents: (agents: BotAgent[]) => void;
  setFleetData: (data: FleetData) => void;
  dispatch: (agentId: string, task: string) => Promise<boolean>;
  refresh: () => Promise<void>;
  subscribe: (listener: () => void) => void;
  isLoading: boolean;
}

export function createFleetStore(): UseFleetReturn {
  let agents: BotAgent[] = [];
  let crew: CrewMember[] = [];
  let selectedId: string | null = null;
  let isLoading = true;
  let weeklyUsagePercent: number | undefined;
  let source: 'neon' | 'example' = 'example';
  const listeners = new Set<() => void>();

  const notify = () => {
    listeners.forEach((listener) => listener());
  };

  const applyFleetData = (data: FleetData) => {
    const normalized = normalizeFleet(data);
    agents = normalized.agents;
    crew = normalized.crew ?? [];
    weeklyUsagePercent = normalized.weeklyUsagePercent;
    source = normalized.source ?? 'example';
  };

  const refresh = async (silent = false) => {
    if (!silent) isLoading = true;
    try {
      const data = await fetchFleetData();
      applyFleetData(data);
      notify();
    } catch (error) {
      console.error('Failed to fetch fleet data:', error);
    } finally {
      isLoading = false;
    }
  };

  const selectAgent = (id: string | null) => {
    selectedId = id;
  };

  const setAgents = (newAgents: BotAgent[]) => {
    agents = newAgents;
    isLoading = false;
  };

  const setFleetData = (data: FleetData) => {
    applyFleetData(data);
    isLoading = false;
    notify();
  };

  const dispatch = async (agentId: string, task: string): Promise<boolean> => {
    const result = await dispatchTask(agentId, task);
    if (result) {
      agents = agents.map((a) => (a.id === agentId ? result : a));
      return true;
    }
    agents = agents.map((a) =>
      a.id === agentId
        ? { ...a, status: 'active' as const, currentTask: task, lastThought: 'Task assigned locally' }
        : a
    );
    return true;
  };

  const eventSource = createEventSource((data: FleetData) => {
    applyFleetData(data);
    isLoading = false;
    notify();
  });

  if (!eventSource) {
    refresh();
  }

  setInterval(() => {
    void refresh(true);
  }, 5000);

  return {
    get agents() {
      return agents;
    },
    get crew() {
      return crew;
    },
    get counts() {
      return computeFleetCounts(agents, crew);
    },
    get aggregateQuota() {
      return computeAggregateQuota(agents, weeklyUsagePercent);
    },
    get source() {
      return source;
    },
    get selectedAgent() {
      return agents.find((a) => a.id === selectedId) || null;
    },
    get isLoading() {
      return isLoading;
    },
    selectAgent,
    setAgents,
    setFleetData,
    dispatch,
    refresh,
    subscribe(listener: () => void) {
      listeners.add(listener);
    },
  };
}
