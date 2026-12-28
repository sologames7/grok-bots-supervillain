import { SceneManager } from './components/SceneManager';
import {
  createTopBar,
  createCameraControls,
  createFileDropZone,
  createVisibilityPanel,
  createFleetList,
  createInspectorPanel,
} from './components/UI';
import { createFleetStore } from './hooks/useFleet';
import { getModelUrl, getFallbackModelUrl } from './utils/api';
import type { CameraPreset, SceneNode, FleetData } from './types';
import './styles.css';

async function main(): Promise<void> {
  const app = document.getElementById('app');
  if (!app) throw new Error('App container not found');

  const viewerContainer = document.createElement('div');
  viewerContainer.id = 'viewer';
  app.appendChild(viewerContainer);

  const uiContainer = document.createElement('div');
  uiContainer.id = 'ui';
  app.appendChild(uiContainer);

  const leftPanel = document.createElement('div');
  leftPanel.className = 'left-panel';
  uiContainer.appendChild(leftPanel);

  const rightPanel = document.createElement('div');
  rightPanel.className = 'right-panel';
  uiContainer.appendChild(rightPanel);

  const scene = new SceneManager(viewerContainer);
  const fleet = createFleetStore();

  const topBar = createTopBar(uiContainer);

  createCameraControls(leftPanel, (preset: CameraPreset) => {
    scene.applyPreset(preset.name);
  });

  let visibilityPanel: { update: (nodes: SceneNode[]) => void };

  createFileDropZone(
    leftPanel,
    async (file: File) => {
      try {
        await scene.loadGLBFromFile(file);
        const nodes = scene.getToggleableNodes();
        visibilityPanel.update(nodes);
        updateUI();
      } catch (error) {
        console.error('Failed to load GLB file:', error);
      }
    },
    async (file: File) => {
      try {
        const text = await file.text();
        const data: FleetData = JSON.parse(text);
        if (!Array.isArray(data.agents)) {
          throw new Error('Invalid fleet data: agents must be an array');
        }
        fleet.setAgents(data.agents);
        updateUI();
        console.log(`Loaded ${data.agents.length} agents from ${file.name}`);
      } catch (error) {
        console.error('Failed to load fleet JSON:', error);
      }
    }
  );

  const fleetList = createFleetList(rightPanel, (id: string) => {
    fleet.selectAgent(id);
    scene.focusOnStation(id);
    updateUI();
  });

  const inspector = createInspectorPanel(uiContainer);

  scene.setClickHandler((id: string) => {
    fleet.selectAgent(id);
    scene.focusOnStation(id);
    updateUI();
  });

  function updateUI(): void {
    topBar.update(fleet.counts, fleet.aggregateQuota);
    fleetList.update(fleet.agents, fleet.selectedAgent?.id ?? null);
    scene.updateBeacons(fleet.agents);

    if (fleet.selectedAgent) {
      inspector.show(fleet.selectedAgent, async (task: string) => {
        await fleet.dispatch(fleet.selectedAgent!.id, task);
        updateUI();
      });
    } else {
      inspector.hide();
    }
  }

  try {
    await scene.loadGLB(getModelUrl());
    console.log('Model loaded from API');
  } catch {
    console.warn('API model unavailable, trying fallback...');
    try {
      await scene.loadGLB(getFallbackModelUrl());
      console.log('Fallback model loaded');
    } catch (error) {
      console.error('Failed to load any model:', error);
    }
  }

  const toggleableNodes = scene.getToggleableNodes();
  visibilityPanel = createVisibilityPanel(leftPanel, toggleableNodes, (name, visible) => {
    scene.setNodeVisibility(name, visible);
  });

  await fleet.refresh();
  updateUI();
}

main().catch(console.error);
