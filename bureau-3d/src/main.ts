import { SceneManager } from './components/SceneManager';
import {
  createTopBar,
  createFreeFlyHint,
  createCameraControls,
  createFileDropZone,
  createVisibilityPanel,
  createFleetList,
  createInspectorPanel,
  createPoleLegend,
  createAssetsPanel,
} from './components/UI';
import { createConsolePanel } from './components/ConsolePanel';
import { createFleetStore } from './hooks/useFleet';
import { LiveBinding, createLiveToggle } from './stream/liveBinding';
import {
  readDemoWanted,
  releaseScreenWakeLock,
  requestScreenWakeLock,
  writeDemoWanted,
  type WakeLockSentinelLike,
} from './demo/demoMode';
import { getModelUrl, getFallbackModelUrl, updateAgent } from './utils/api';
import type { CameraPreset, SceneNode, FleetData, BotAgent, MiiAppearance } from './types';
import { teamExploitCount } from './types';
import { demoGareSnapshot } from './command/gareTexture';
import { exampleFlotteEtat, exampleProjets, normalizeFlotteEtat, pollDelay, type FlotteEtat } from './flotte/etat';
import { ROOMS } from './walk/rooms';
import './styles.css';

function bootProgress(percent: number, error?: string | null): void {
  window.__bureauBootProgress?.(percent, error);
}

async function main(): Promise<void> {
  bootProgress(8);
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

  let scene: SceneManager;
  try {
    scene = new SceneManager(viewerContainer);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'WebGL indisponible';
    bootProgress(8, message);
    window.__bureauBootFail?.('webgl', message);
    return;
  }
  bootProgress(35);
  (window as unknown as { __walkPose?: () => { x: number; z: number; yaw: number } }).__walkPose = () => scene.getWalkPose();
  if (new URLSearchParams(window.location.search).get('lot1') === '1') {
    const doorButton = document.createElement('button');
    doorButton.type = 'button';
    doorButton.id = 'lot1-door';
    doorButton.className = 'lot1-fab';
    doorButton.textContent = 'Traverser';
    doorButton.addEventListener('click', () => scene.activateLot1Door());
    uiContainer.appendChild(doorButton);

    const moveButton = document.createElement('button');
    moveButton.type = 'button';
    moveButton.id = 'lot1-move';
    moveButton.className = 'lot1-fab lot1-move';
    moveButton.hidden = true;
    moveButton.textContent = 'Déplacer la porte';
    moveButton.addEventListener('click', () => scene.toggleLot1MoveMode());
    uiContainer.appendChild(moveButton);

    if (new URLSearchParams(window.location.search).get('demo') === '1') {
      uiContainer.classList.add('lot1-demo');
    }
  }
  const fleet = createFleetStore();
  let selectedCrewId: string | null = null;

  const flyHint = createFreeFlyHint(uiContainer);
  const topBar = createTopBar(
    uiContainer,
    (mode) => {
      scene.setCameraMode(mode);
      uiContainer.classList.toggle('walk-mode', mode === 'walk');
      flyHint.setText(mode === 'walk'
        ? 'Marche · ZQSD/WASD · E · M salles · manette'
        : 'WASD/ZQSD · Clic droit regarder · Q/E haut/bas · Molette avancer');
      flyHint.setVisible(mode === 'freefly' || mode === 'walk');
    },
    (view) => {
      scene.setView(view);
    }
  );

  createCameraControls(leftPanel, (preset: CameraPreset) => {
    scene.applyPreset(preset.name);
  });

  const openDeck = () => scene.focusCommandDeck();
  uiContainer.querySelector('.deck-toggle')?.addEventListener('click', openDeck);
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'KeyP' || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    openDeck();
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
        fleet.setFleetData(data);
        updateUI();
        console.log(`Loaded ${data.agents.length} agents from ${file.name}`);
      } catch (error) {
        console.error('Failed to load fleet JSON:', error);
      }
    }
  );

  const poleLegend = createPoleLegend(uiContainer);
  createAssetsPanel(uiContainer);
  createConsolePanel(uiContainer);

  const liveBinding = new LiveBinding({
    host: scene,
    overlay: uiContainer,
  });
  let liveToggle: { setEnabled: (enabled: boolean) => void } | null = null;
  const topBarEl = uiContainer.querySelector('.top-bar');
  if (topBarEl instanceof HTMLElement) {
    liveToggle = createLiveToggle(topBarEl, (enabled) => {
      void liveBinding.setEnabled(enabled);
    });
  }

  const demoButton = document.createElement('button');
  demoButton.type = 'button';
  demoButton.className = 'demo-fab';
  demoButton.textContent = 'Démo';
  uiContainer.appendChild(demoButton);

  let demoOn = false;
  let wakeLock: WakeLockSentinelLike | null = null;

  const holdScreen = async () => {
    if (!demoOn || document.visibilityState !== 'visible') return;
    wakeLock = await requestScreenWakeLock(navigator);
  };

  const setDemo = async (enabled: boolean) => {
    demoOn = enabled;
    writeDemoWanted(window.localStorage, enabled);
    demoButton.textContent = enabled ? 'Quitter' : 'Démo';
    demoButton.classList.toggle('active', enabled);
    demoButton.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    uiContainer.classList.toggle('demo-mode', enabled);
    liveBinding.setDemoPresentation(enabled);
    scene.setGareDemo(enabled);
    scene.setCinematic(enabled);
    liveToggle?.setEnabled(enabled);
    await liveBinding.setEnabled(enabled);
    if (enabled) {
      await holdScreen();
      return;
    }
    await releaseScreenWakeLock(wakeLock);
    wakeLock = null;
    if (new URLSearchParams(window.location.search).get('demo') === '1') {
      const url = new URL(window.location.href);
      url.searchParams.delete('demo');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  };

  demoButton.addEventListener('click', () => {
    void setDemo(!demoOn);
  });

  document.addEventListener('visibilitychange', () => {
    if (demoOn && document.visibilityState === 'visible') void holdScreen();
  });

  if (readDemoWanted(window.location.search, window.localStorage)) {
    void setDemo(true);
  }

  const fleetList = createFleetList(
    rightPanel,
    (id: string) => {
      selectFigure(id);
      updateUI();
    },
    (id: string) => {
      selectFigure(id);
      scene.focusOnStation(id);
      updateUI();
    }
  );

  const inspector = createInspectorPanel(
    uiContainer,
    async (agentId: string, task: string) => {
      await fleet.dispatch(agentId, task);
      updateUI();
    },
    async (agentId: string, updates: Partial<Pick<BotAgent, 'bio' | 'mii'>>) => {
      const result = await updateAgent(agentId, updates);
      if (result) {
        const agent = fleet.agents.find((a) => a.id === agentId);
        if (agent) {
          if (updates.bio !== undefined) agent.bio = updates.bio;
          if (updates.mii !== undefined) agent.mii = { ...agent.mii, ...updates.mii } as MiiAppearance;
          scene.updateMiis(fleet.agents);
        }
      }
    },
    (agentId: string) => {
      scene.focusOnStation(agentId);
    },
    () => {
      fleet.selectAgent(null);
      selectedCrewId = null;
      updateUI();
    }
  );

  function selectFigure(id: string): void {
    if (fleet.crew.some((member) => member.id === id)) {
      selectedCrewId = id;
      fleet.selectAgent(null);
      return;
    }
    selectedCrewId = null;
    fleet.selectAgent(id);
  }

  const reticle = document.createElement('div');
  reticle.className = 'gamepad-reticle hidden';
  reticle.setAttribute('aria-hidden', 'true');
  uiContainer.appendChild(reticle);

  function cycleFigure(direction: number): void {
    const ids = [
      ...fleet.agents.filter((agent) => agent.status !== 'archived').map((agent) => agent.id),
      ...fleet.agents.filter((agent) => agent.status === 'archived').map((agent) => agent.id),
      ...fleet.crew.map((member) => member.id),
    ];
    if (ids.length === 0) return;
    const current = fleet.selectedAgent?.id ?? selectedCrewId;
    const index = current ? ids.indexOf(current) : -1;
    const next = ids[(index + direction + ids.length) % ids.length];
    selectFigure(next);
    updateUI();
  }

  scene.setGamepadHandlers({
    onSelect: (id) => {
      selectFigure(id);
      updateUI();
    },
    onBack: () => {
      fleet.selectAgent(null);
      selectedCrewId = null;
      updateUI();
    },
    onCycle: (direction) => cycleFigure(direction),
    onToggleMode: () => {
      const current = scene.getCameraMode();
      const next = current === 'orbit' ? 'walk' : 'orbit';
      scene.setCameraMode(next);
      topBar.setCameraMode(next);
      uiContainer.classList.toggle('walk-mode', next === 'walk');
      flyHint.setText('Marche · ZQSD/WASD · souris verrouillée · manette · joystick gauche');
      flyHint.setVisible(next === 'walk');
    },
    onConnection: (connected) => {
      topBar.setGamepadConnected(connected);
      reticle.classList.toggle('hidden', !connected);
    },
  });

  scene.setClickHandler((id: string) => {
    selectFigure(id);
    updateUI();
  });

  scene.setDoubleClickHandler((id: string) => {
    selectFigure(id);
    scene.focusOnStation(id);
    updateUI();
  });

  scene.setMoveHandler(async (id: string, position: [number, number, number]) => {
    const result = await updateAgent(id, { position });
    if (result) {
      const agent = fleet.agents.find((a) => a.id === id);
      if (agent) {
        agent.position = position;
      }
    }
  });

  function updateUI(): void {
    topBar.update(fleet.counts, fleet.aggregateQuota, fleet.source);
    poleLegend.update(fleet.agents);
    fleetList.update(fleet.agents, fleet.selectedAgent?.id ?? selectedCrewId, fleet.crew);
    scene.updateMiis(fleet.agents);
    scene.updateCrew(fleet.crew);

    const selectedCrew = fleet.crew.find((member) => member.id === selectedCrewId) ?? null;
    if (fleet.selectedAgent) {
      inspector.show(fleet.selectedAgent, teamExploitCount(fleet.agents));
      flyHint.setRaised(true);
      uiContainer.classList.add('card-open');
    } else if (selectedCrew) {
      inspector.showCrew(selectedCrew);
      flyHint.setRaised(true);
      uiContainer.classList.add('card-open');
    } else {
      inspector.hide();
      flyHint.setRaised(false);
      uiContainer.classList.remove('card-open');
    }
  }

  bootProgress(55);
  try {
    await scene.loadGLB(getModelUrl());
    console.log('Model loaded from API');
  } catch {
    console.warn('API model unavailable, trying fallback...');
    try {
      await scene.loadGLB(getFallbackModelUrl());
      console.log('Fallback model loaded');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Modèle indisponible';
      console.error('Failed to load any model:', error);
      bootProgress(70, message);
    }
  }
  bootProgress(78);

  const toggleableNodes = scene.getToggleableNodes();
  visibilityPanel = createVisibilityPanel(leftPanel, toggleableNodes, (name, visible) => {
    scene.setNodeVisibility(name, visible);
  });

  fleet.subscribe(() => {
    updateUI();
    scene.refreshGareBoard();
  });
  await fleet.refresh();
  updateUI();
  const params = new URLSearchParams(window.location.search);
  const deckQuery = params.get('deck');
  const screensPath = window.location.pathname.replace(/\/+$/, '') === '/ecrans';
  if (deckQuery === '1' || deckQuery === 'screen' || screensPath) {
    window.setTimeout(() => {
      if (deckQuery === 'screen' || screensPath) scene.focusRenderRoom();
      else scene.focusCommandDeck();
    }, 1200);
  }

  const roomMenu = document.createElement('div');
  roomMenu.id = 'room-menu';
  roomMenu.className = 'room-menu hidden';
  roomMenu.innerHTML = `<strong>Salles</strong>${ROOMS.map((room) => `<button type="button" data-room="${room.id}">${room.label}</button>`).join('')}`;
  uiContainer.appendChild(roomMenu);
  roomMenu.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest('button');
    const id = button?.getAttribute('data-room');
    if (id) scene.travelToRoom(id);
  });

  const exempleBadge = document.createElement('div');
  exempleBadge.className = 'exemple-badge hidden';
  exempleBadge.textContent = 'EXEMPLE';
  uiContainer.appendChild(exempleBadge);

  const applyEtat = (etat: FlotteEtat) => {
    scene.applyFlotte(etat);
    exempleBadge.classList.toggle('hidden', etat.source !== 'example' && !etat.projetsExemple);
  };

  const withProjets = (etat: FlotteEtat): FlotteEtat => {
    if (!etat.projetsExemple) return etat;
    return { ...etat, ...exampleProjets(), projetsExemple: true };
  };

  const loadEtat = async (): Promise<FlotteEtat> => {
    const demo = readDemoWanted(window.location.search, window.localStorage);
    if (demo) {
      const mapped = normalizeFlotteEtat(demoGareSnapshot(), 'snapshot');
      if (mapped) return withProjets(mapped);
    }
    try {
      const response = await fetch('/api/flotte/etat', { cache: 'no-store' });
      if (response.ok) {
        const mapped = normalizeFlotteEtat(await response.json(), 'qg');
        if (mapped && mapped.bots.length > 0) return withProjets(mapped);
      }
    } catch {
      // The QG URL is optional. The snapshot is the next source.
    }
    try {
      const response = await fetch('/api/fleet/snapshot', { cache: 'no-store' });
      if (response.ok) {
        const mapped = normalizeFlotteEtat(await response.json(), 'snapshot');
        if (mapped && mapped.bots.length > 0) return withProjets(mapped);
      }
    } catch {
      // Example state stays visible when no snapshot answers.
    }
    return exampleFlotteEtat();
  };

  let failures = 0;
  let demoPromoted = false;
  let demoEtat: FlotteEtat | null = null;
  const pollEtat = async () => {
    try {
      const demo = readDemoWanted(window.location.search, window.localStorage);
      const etat = demo && demoEtat ? demoEtat : await loadEtat();
      if (demo) demoEtat = etat;
      failures = etat.source === 'example' ? failures + 1 : 0;
      applyEtat(etat);
      if (demo && !demoPromoted && etat.projets_en_cours.length > 0) {
        demoPromoted = true;
        window.setTimeout(() => {
          const current = demoEtat ?? etat;
          const moving = current.projets_en_cours[0];
          if (!moving) return;
          demoEtat = {
            ...current,
            projets_en_cours: current.projets_en_cours.slice(1),
            projets_termines: [...current.projets_termines, { ...moving, termine_le: new Date().toISOString() }],
          };
          applyEtat(demoEtat);
        }, 17000);
      }
    } catch {
      failures += 1;
      applyEtat(exampleFlotteEtat());
    }
    window.setTimeout(() => {
      void pollEtat();
    }, pollDelay(failures));
  };
  void pollEtat();

  window.addEventListener('keydown', (event) => {
    if (event.code !== 'KeyM' || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    if (scene.getCameraMode() !== 'walk') scene.setCameraMode('walk');
    uiContainer.classList.add('walk-mode');
    topBar.setCameraMode('walk');
    const menu = document.getElementById('room-menu');
    scene.setRoomMenu(menu?.classList.contains('hidden') ?? true);
  });

  if (params.get('walk') === '1') {
    const openWalk = () => {
      scene.enterWalkAtCommand();
      topBar.setCameraMode('walk');
      uiContainer.classList.add('walk-mode');
      flyHint.setText('Marche · ZQSD/WASD · E · M salles · manette');
      flyHint.setVisible(true);
    };
    window.setTimeout(openWalk, 1200);
    window.setTimeout(openWalk, 2400);
  }
  bootProgress(100);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : 'Démarrage interrompu';
  bootProgress(window.__bureauBoot?.percent ?? 0, message);
  window.__bureauBootFail?.('boot-error', message);
  console.error(error);
});
