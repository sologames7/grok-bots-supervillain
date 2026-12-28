import type { BotAgent, FleetData, FleetCounts, AggregateQuota } from '@/types';
import { computeFleetCounts, computeAggregateQuota } from '@/types';
import { fetchFleetData, dispatchTask, createEventSource } from '@/utils/api';

export interface UseFleetReturn {
  agents: BotAgent[];
  counts: FleetCounts;
  aggregateQuota: AggregateQuota;
  selectedAgent: BotAgent | null;
  selectAgent: (id: string | null) => void;
  setAgents: (agents: BotAgent[]) => void;
  dispatch: (agentId: string, task: string) => Promise<boolean>;
  refresh: () => Promise<void>;
  isLoading: boolean;
}

export function createFleetStore(): UseFleetReturn {
  let agents: BotAgent[] = [];
  let selectedId: string | null = null;
  let isLoading = true;

  const updateAgents = (newAgents: BotAgent[]) => {
    agents = newAgents;
  };

  const refresh = async () => {
    isLoading = true;
    try {
      const data = await fetchFleetData();
      updateAgents(data.agents);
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
    updateAgents(data.agents);
    isLoading = false;
  });

  if (!eventSource) {
    refresh();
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
    setAgents,
    dispatch,
    refresh,
  };
}
