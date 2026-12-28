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
import type { CameraPreset, SceneNode } from './types';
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

  createFileDropZone(leftPanel, async (file: File) => {
    try {
      await scene.loadGLBFromFile(file);
      const nodes = scene.getToggleableNodes();
      visibilityPanel.update(nodes);
    } catch (error) {
      console.error('Failed to load file:', error);
    }
  });

  let visibilityPanel: { update: (nodes: SceneNode[]) => void };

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
    await scene.loadGLB('/models/hq-base.glb');
    console.log('GLB loaded successfully');
  } catch (error) {
    console.error('Failed to load default GLB:', error);
  }

  const toggleableNodes = scene.getToggleableNodes();
  visibilityPanel = createVisibilityPanel(leftPanel, toggleableNodes, (name, visible) => {
    scene.setNodeVisibility(name, visible);
  });

  await fleet.refresh();
  updateUI();

  setInterval(() => {
    updateUI();
  }, 1000);
}

main().catch(console.error);
