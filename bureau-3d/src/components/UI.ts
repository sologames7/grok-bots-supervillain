import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { BotAgent, CrewMember, FleetCounts, AggregateQuota, SceneNode, CameraPreset, MiiAppearance, HairStyle, Accessory, Expression } from '@/types';
import { CAMERA_PRESETS, DEFAULT_MII, ZONE_COLORS, POLE_COLORS, isPoleColor, poleHex, bioBaseLines, bioExploits } from '@/types';

export type CameraMode = 'orbit' | 'freefly' | 'walk';
export type SceneView = 'ship' | 'hq';

export function createTopBar(
  container: HTMLElement,
  onCameraModeChange?: (mode: CameraMode) => void,
  onViewChange?: (view: SceneView) => void
): {
  update: (counts: FleetCounts, quota: AggregateQuota, source?: 'neon' | 'example') => void;
  setCameraMode: (mode: CameraMode) => void;
  setGamepadConnected: (connected: boolean) => void;
} {
  const bar = document.createElement('div');
  bar.className = 'top-bar';
  bar.innerHTML = `
    <div class="top-bar-title">Bureau 3D - Fleet Supervision</div>
    <div class="camera-mode-toggle" role="group" aria-label="Camera mode">
      <button type="button" class="mode-btn active" data-mode="orbit">Orbit</button>
      <button type="button" class="mode-btn" data-mode="freefly">Libre</button>
      <button type="button" class="mode-btn" data-mode="walk">Marche</button>
    </div>
    <div class="camera-mode-toggle scene-view-toggle" role="group" aria-label="Scene view">
      <button type="button" class="mode-btn active" data-view="ship">Bateau</button>
      <button type="button" class="mode-btn" data-view="hq">QG</button>
    </div>
    <button type="button" class="mode-btn assets-toggle">Assets</button>
    <button type="button" class="mode-btn console-toggle">Console</button>
    <button type="button" class="mode-btn deck-toggle">Poupe</button>
    <div class="top-bar-stats">
      <span class="stat active"><span class="count">0</span> Active</span>
      <span class="stat idle"><span class="count">0</span> Idle</span>
      <span class="stat blocked"><span class="count">0</span> Blocked</span>
      <span class="stat archived"><span class="count">0</span> Archived</span>
      <span class="stat crew"><span class="count">0</span> Crew</span>
      <span class="quota-bar"><div class="quota-fill"></div><span class="quota-text">0%</span></span>
      <span class="source-pill demo">Demo</span>
      <span class="gamepad-pill hidden">Manette connectée</span>
    </div>
  `;
  container.appendChild(bar);

  const modeButtons = bar.querySelectorAll('.camera-mode-toggle:not(.scene-view-toggle) .mode-btn');
  const setCameraMode = (mode: CameraMode) => {
    modeButtons.forEach((button) => {
      button.classList.toggle('active', (button as HTMLElement).dataset.mode === mode);
    });
  };
  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn as HTMLElement).dataset.mode as CameraMode;
      setCameraMode(mode);
      onCameraModeChange?.(mode);
    });
  });

  const viewButtons = bar.querySelectorAll('.scene-view-toggle .mode-btn');
  viewButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const view = (btn as HTMLElement).dataset.view as SceneView;
      viewButtons.forEach((b) => b.classList.toggle('active', b === btn));
      onViewChange?.(view);
    });
  });

  const activeCount = bar.querySelector('.stat.active .count') as HTMLElement;
  const idleCount = bar.querySelector('.stat.idle .count') as HTMLElement;
  const blockedCount = bar.querySelector('.stat.blocked .count') as HTMLElement;
  const archivedCount = bar.querySelector('.stat.archived .count') as HTMLElement;
  const crewCount = bar.querySelector('.stat.crew .count') as HTMLElement;
  const quotaFill = bar.querySelector('.quota-fill') as HTMLElement;
  const quotaText = bar.querySelector('.quota-text') as HTMLElement;
  const sourcePill = bar.querySelector('.source-pill') as HTMLElement;
  const gamepadPill = bar.querySelector('.gamepad-pill') as HTMLElement;

  return {
    setCameraMode,
    setGamepadConnected(connected: boolean) {
      gamepadPill.classList.toggle('hidden', !connected);
    },
    update(counts: FleetCounts, quota: AggregateQuota, source: 'neon' | 'example' = 'example') {
      activeCount.textContent = String(counts.active);
      idleCount.textContent = String(counts.idle);
      blockedCount.textContent = String(counts.blocked);
      archivedCount.textContent = String(counts.archived);
      crewCount.textContent = String(counts.crew);
      quotaFill.style.width = `${Math.min(quota.percentage, 100)}%`;
      quotaText.textContent = `${quota.percentage.toFixed(1)}%`;
      const live = source === 'neon';
      sourcePill.textContent = live ? 'Neon Live' : 'Demo';
      sourcePill.classList.toggle('live', live);
      sourcePill.classList.toggle('demo', !live);
    },
  };
}

export function createFreeFlyHint(container: HTMLElement): {
  setVisible: (visible: boolean) => void;
  setText: (text: string) => void;
  setRaised: (raised: boolean) => void;
} {
  const hint = document.createElement('div');
  hint.className = 'freefly-hint hidden';
  hint.textContent = 'WASD/ZQSD · Clic droit regarder · Q/E haut/bas · Molette avancer';
  container.appendChild(hint);

  return {
    setText(text: string) {
      hint.textContent = text;
    },
    setVisible(visible: boolean) {
      hint.classList.toggle('hidden', !visible);
    },
    setRaised(raised: boolean) {
      hint.classList.toggle('raised', raised);
    },
  };
}

export function createCameraControls(
  container: HTMLElement,
  onPresetClick: (preset: CameraPreset) => void
): HTMLElement {
  const controls = document.createElement('div');
  controls.className = 'camera-controls';
  controls.innerHTML = `<div class="panel-title">Camera</div>`;

  CAMERA_PRESETS.forEach((preset) => {
    const btn = document.createElement('button');
    btn.className = 'camera-btn';
    btn.textContent = preset.name;
    btn.addEventListener('click', () => onPresetClick(preset));
    controls.appendChild(btn);
  });

  container.appendChild(controls);
  return controls;
}

export function createFileDropZone(
  container: HTMLElement,
  onGLBFile: (file: File) => void,
  onFleetFile?: (file: File) => void
): HTMLElement {
  const zone = document.createElement('div');
  zone.className = 'file-controls';
  zone.innerHTML = `
    <input type="file" id="glb-input" accept=".glb,.gltf" style="display: none;">
    <input type="file" id="fleet-input" accept=".json" style="display: none;">
    <button class="file-btn">Load .GLB</button>
    <button class="file-btn fleet-btn">Load Fleet JSON</button>
    <div class="drop-hint">or drag & drop</div>
  `;

  const glbInput = zone.querySelector('#glb-input') as HTMLInputElement;
  const fleetInput = zone.querySelector('#fleet-input') as HTMLInputElement;
  const glbBtn = zone.querySelector('.file-btn:not(.fleet-btn)') as HTMLButtonElement;
  const fleetBtn = zone.querySelector('.fleet-btn') as HTMLButtonElement;

  glbBtn.addEventListener('click', () => glbInput.click());
  fleetBtn.addEventListener('click', () => fleetInput.click());

  glbInput.addEventListener('change', () => {
    if (glbInput.files?.[0]) {
      onGLBFile(glbInput.files[0]);
      glbInput.value = '';
    }
  });

  fleetInput.addEventListener('change', () => {
    if (fleetInput.files?.[0] && onFleetFile) {
      onFleetFile(fleetInput.files[0]);
      fleetInput.value = '';
    }
  });

  document.body.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('drag-over');
  });

  document.body.addEventListener('dragleave', () => {
    zone.classList.remove('drag-over');
  });

  document.body.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const file = e.dataTransfer?.files[0];
    if (file) {
      if (file.name.endsWith('.glb') || file.name.endsWith('.gltf')) {
        onGLBFile(file);
      } else if (file.name.endsWith('.json') && onFleetFile) {
        onFleetFile(file);
      }
    }
  });

  container.appendChild(zone);
  return zone;
}

export function createVisibilityPanel(
  container: HTMLElement,
  nodes: SceneNode[],
  onToggle: (name: string, visible: boolean) => void
): {
  update: (nodes: SceneNode[]) => void;
} {
  const panel = document.createElement('div');
  panel.className = 'visibility-panel collapsed';
  panel.innerHTML = `
    <div class="panel-header">
      <span class="panel-title">Visibility</span>
      <button class="toggle-btn">▼</button>
    </div>
    <div class="panel-content"></div>
  `;

  const header = panel.querySelector('.panel-header') as HTMLElement;
  const content = panel.querySelector('.panel-content') as HTMLElement;
  const toggleBtn = panel.querySelector('.toggle-btn') as HTMLElement;

  header.addEventListener('click', () => {
    panel.classList.toggle('collapsed');
    toggleBtn.textContent = panel.classList.contains('collapsed') ? '▼' : '▲';
  });

  const update = (updatedNodes: SceneNode[]) => {
    content.innerHTML = '';
    updatedNodes.forEach((node) => {
      const item = document.createElement('label');
      item.className = 'visibility-item';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = node.visible;
      const name = document.createElement('span');
      name.className = 'node-name';
      name.textContent = node.name;
      item.append(checkbox, name);
      checkbox.addEventListener('change', () => onToggle(node.name, checkbox.checked));
      content.appendChild(item);
    });
  };

  update(nodes);
  container.appendChild(panel);

  return { update };
}

export function createPoleLegend(container: HTMLElement): {
  update: (agents: BotAgent[]) => void;
} {
  const legend = document.createElement('div');
  legend.className = 'pole-legend';
  legend.setAttribute('aria-label', 'Pôles');
  container.appendChild(legend);

  return {
    update(agents: BotAgent[]) {
      const seen = new Map<string, string>();
      for (const agent of agents) {
        if (!agent.pole || !isPoleColor(agent.color) || seen.has(agent.pole)) continue;
        seen.set(agent.pole, POLE_COLORS[agent.color]);
      }
      legend.replaceChildren();
      legend.hidden = seen.size === 0;
      for (const [pole, color] of seen) {
        const item = document.createElement('span');
        item.className = 'pole-chip';
        const swatch = document.createElement('span');
        swatch.className = 'pole-swatch';
        swatch.style.background = color;
        const name = document.createElement('span');
        name.textContent = pole;
        item.append(swatch, name);
        legend.appendChild(item);
      }
    },
  };
}

export function createFleetList(
  container: HTMLElement,
  onSelect: (id: string) => void,
  onFocus: (id: string) => void
): {
  update: (agents: BotAgent[], selectedId: string | null, crew?: CrewMember[]) => void;
} {
  const panel = document.createElement('div');
  panel.className = 'fleet-panel';
  panel.innerHTML = `
    <div class="panel-title">Fleet</div>
    <div class="fleet-list"></div>
  `;

  const list = panel.querySelector('.fleet-list') as HTMLElement;
  container.appendChild(panel);

  const itemElements = new Map<string, HTMLElement>();

  return {
    update(agents: BotAgent[], selectedId: string | null, crew: CrewMember[] = []) {
      const existingIds = new Set(itemElements.keys());
      const ordered = [
        ...agents.filter((agent) => agent.status !== 'archived'),
        ...agents.filter((agent) => agent.status === 'archived'),
      ];

      ordered.forEach((agent) => {
        existingIds.delete(agent.id);

        let item = itemElements.get(agent.id);
        if (!item) {
          item = document.createElement('div');
          item.dataset.agentId = agent.id;
          item.innerHTML = `
            <span class="status-dot"></span>
            <span class="agent-label"></span>
            <span class="agent-zone"></span>
          `;
          item.addEventListener('click', () => onSelect(agent.id));
          item.addEventListener('dblclick', () => onFocus(agent.id));
          list.appendChild(item);
          itemElements.set(agent.id, item);
        }

        item.className = `fleet-item status-${safeStatus(agent.status)} ${agent.id === selectedId ? 'selected' : ''}`;
        const labelEl = item.querySelector('.agent-label') as HTMLElement;
        const zoneEl = item.querySelector('.agent-zone') as HTMLElement;
        labelEl.textContent = agent.label;
        zoneEl.textContent = agent.room || agent.zone;
        list.appendChild(item);
      });

      crew.forEach((member) => {
        existingIds.delete(member.id);
        let item = itemElements.get(member.id);
        if (!item) {
          item = document.createElement('div');
          item.dataset.agentId = member.id;
          item.innerHTML = `
            <span class="status-dot"></span>
            <span class="agent-label"></span>
            <span class="agent-zone"></span>
          `;
          item.addEventListener('click', () => onSelect(member.id));
          item.addEventListener('dblclick', () => onFocus(member.id));
          itemElements.set(member.id, item);
        }
        item.className = `fleet-item status-crew ${member.id === selectedId ? 'selected' : ''}`;
        const labelEl = item.querySelector('.agent-label') as HTMLElement;
        const zoneEl = item.querySelector('.agent-zone') as HTMLElement;
        labelEl.textContent = member.label;
        zoneEl.textContent = member.room || 'pont';
        list.appendChild(item);
      });

      existingIds.forEach((id) => {
        const item = itemElements.get(id);
        if (item) {
          item.remove();
          itemElements.delete(id);
        }
      });
    },
  };
}

const BOT_STATUSES = new Set(['active', 'idle', 'blocked', 'offline', 'archived']);
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function safeStatus(status: string): string {
  return BOT_STATUSES.has(status) ? status : 'offline';
}

function safeHex(color: string | undefined, fallback: string): string {
  return color && HEX_COLOR.test(color) ? color : fallback;
}

function appendFicheRow(parent: HTMLElement, label: string, value: HTMLElement): void {
  const row = document.createElement('div');
  row.className = 'fiche-row';
  const labelEl = document.createElement('span');
  labelEl.className = 'fiche-label';
  labelEl.textContent = label;
  row.append(labelEl, value);
  parent.appendChild(row);
}

function ficheValue(text: string, extraClass = ''): HTMLSpanElement {
  const value = document.createElement('span');
  value.className = extraClass ? `fiche-value ${extraClass}` : 'fiche-value';
  value.textContent = text;
  return value;
}

const SKIN_COLORS = ['#f5d0c5', '#e8beac', '#d4a574', '#c68642', '#8d5524', '#5c3317'];
const HAIR_COLORS = ['#1a1a1a', '#2c1810', '#654321', '#8b4513', '#d4a574', '#ff6b35', '#e8e8e8'];
const SHIRT_COLORS = ['#4a90d9', '#14b8a6', '#f97316', '#8b5cf6', '#22c55e', '#ef4444', '#1e3a5f', '#6366f1'];
const HAIR_STYLES: HairStyle[] = ['short', 'spiky', 'bob', 'bald', 'ponytail'];
const ACCESSORIES: Accessory[] = ['none', 'glasses', 'cap', 'headset', 'crown'];
const EXPRESSIONS: Expression[] = ['happy', 'focused', 'chill', 'alert'];

export function createInspectorPanel(
  container: HTMLElement,
  onDispatch: (agentId: string, task: string) => void,
  onUpdateAgent: (agentId: string, updates: Partial<Pick<BotAgent, 'bio' | 'mii'>>) => void,
  onFocus: (agentId: string) => void,
  onClose?: () => void
): {
  show: (agent: BotAgent, teamExploits?: number) => void;
  showCrew: (member: CrewMember) => void;
  hide: () => void;
} {
  const panel = document.createElement('div');
  panel.className = 'inspector-panel hidden';
  panel.innerHTML = `
    <div class="inspector-header">
      <span class="inspector-title"></span>
      <div class="inspector-tabs">
        <button class="tab-btn active" data-tab="fiche">Fiche de vie</button>
        <button class="tab-btn" data-tab="mii">Éditeur Mii</button>
      </div>
      <button class="focus-btn">Focus</button>
      <button class="close-btn">×</button>
    </div>
    <div class="inspector-content">
      <div class="tab-content fiche-tab active"></div>
      <div class="tab-content mii-tab"></div>
    </div>
  `;

  const closeBtn = panel.querySelector('.close-btn') as HTMLElement;
  const focusBtn = panel.querySelector('.focus-btn') as HTMLElement;
  const title = panel.querySelector('.inspector-title') as HTMLElement;
  const ficheTab = panel.querySelector('.fiche-tab') as HTMLElement;
  const miiTab = panel.querySelector('.mii-tab') as HTMLElement;
  const tabBtns = panel.querySelectorAll('.tab-btn');
  let focusedAgentId: string | null = null;

  closeBtn.addEventListener('click', () => {
    panel.classList.add('hidden');
    onClose?.();
  });
  focusBtn.addEventListener('click', () => {
    if (focusedAgentId) {
      onFocus(focusedAgentId);
    }
  });

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      tabBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.getAttribute('data-tab');
      ficheTab.classList.toggle('active', tab === 'fiche');
      miiTab.classList.toggle('active', tab === 'mii');
    });
  });

  container.appendChild(panel);

  function renderFiche(agent: BotAgent, teamExploits = 0): void {
    const used = Number.isFinite(agent.tokenQuota?.used) ? agent.tokenQuota.used : 0;
    const limit = Number.isFinite(agent.tokenQuota?.limit) && agent.tokenQuota.limit > 0 ? agent.tokenQuota.limit : 1;
    const quotaPercent = Math.max(0, Math.min(100, (used / limit) * 100));
    const status = safeStatus(agent.status);
    const accent = poleHex(agent) || '#8b93a7';

    ficheTab.replaceChildren();

    const profile = document.createElement('div');
    profile.className = 'profile-card';

    const avatar = document.createElement('div');
    avatar.className = 'profile-avatar';
    avatar.style.background = accent;
    avatar.textContent = (agent.label || '?').trim().slice(0, 1).toUpperCase();

    const identity = document.createElement('div');
    identity.className = 'profile-identity';
    const name = document.createElement('div');
    name.className = 'profile-name';
    name.textContent = agent.label;
    const titleLine = document.createElement('div');
    titleLine.className = 'profile-title';
    titleLine.textContent = agent.pole || agent.activity || status;
    identity.append(name, titleLine);
    profile.append(avatar, identity);
    ficheTab.appendChild(profile);

    const aboutSection = document.createElement('section');
    aboutSection.className = 'profile-section';
    const aboutTitle = document.createElement('h3');
    aboutTitle.textContent = 'À propos';
    const aboutText = document.createElement('p');
    aboutText.className = 'profile-about';
    aboutText.textContent = agent.about?.trim() || 'Mission à préciser';
    aboutSection.append(aboutTitle, aboutText);
    ficheTab.appendChild(aboutSection);

    const bioSection = document.createElement('section');
    bioSection.className = 'profile-section';
    const bioTitle = document.createElement('h3');
    bioTitle.textContent = 'Bio';
    bioSection.appendChild(bioTitle);

    const baseLines = bioBaseLines(agent.bio);
    if (baseLines.length === 0) {
      const emptyBase = document.createElement('p');
      emptyBase.className = 'profile-muted';
      emptyBase.textContent = 'Caractère en cours';
      bioSection.appendChild(emptyBase);
    } else {
      baseLines.forEach((line) => {
        const item = document.createElement('p');
        item.className = 'profile-base';
        item.textContent = line;
        bioSection.appendChild(item);
      });
    }

    const exploitHead = document.createElement('div');
    exploitHead.className = 'exploit-head';
    const exploitTitle = document.createElement('h4');
    exploitTitle.textContent = 'Exploits';
    const counter = document.createElement('span');
    counter.className = 'exploit-count';
    counter.textContent = `${teamExploits} exploits pour l'équipe`;
    exploitHead.append(exploitTitle, counter);
    bioSection.appendChild(exploitHead);

    const exploits = bioExploits(agent.bio);
    if (exploits.length === 0) {
      const upcoming = document.createElement('p');
      upcoming.className = 'profile-muted';
      upcoming.textContent = 'À venir';
      bioSection.appendChild(upcoming);
    } else {
      const timeline = document.createElement('ol');
      timeline.className = 'exploit-timeline';
      exploits.forEach((exploit) => {
        const item = document.createElement('li');
        const date = document.createElement('time');
        date.dateTime = exploit.date;
        date.textContent = exploit.date;
        const task = document.createElement('span');
        task.textContent = exploit.tache;
        item.append(date, task);
        timeline.appendChild(item);
      });
      bioSection.appendChild(timeline);
    }
    ficheTab.appendChild(bioSection);

    appendFicheRow(ficheTab, 'Status', ficheValue(status, `status-badge status-${status}`));
    appendFicheRow(ficheTab, 'Activity', ficheValue(agent.activity ?? ''));
    appendFicheRow(ficheTab, 'Current Task', ficheValue(agent.currentTask || 'None'));

    if (agent.usageShare !== undefined && Number.isFinite(agent.usageShare)) {
      appendFicheRow(ficheTab, 'Usage semaine', ficheValue(`${agent.usageShare}% de l'usage semaine`));
    }

    if (agent.status === 'archived') {
      return;
    }

    const tokenBar = document.createElement('div');
    tokenBar.className = 'token-bar';
    const tokenFill = document.createElement('div');
    tokenFill.className = 'token-fill';
    tokenFill.style.width = `${quotaPercent}%`;
    const tokenText = document.createElement('span');
    tokenText.className = 'token-text';
    tokenText.textContent = `${used.toLocaleString()} / ${limit.toLocaleString()}`;
    tokenBar.append(tokenFill, tokenText);
    appendFicheRow(ficheTab, 'Token Quota', tokenBar);

    if (status === 'idle') {
      const dispatch = document.createElement('div');
      dispatch.className = 'dispatch-section';
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'dispatch-input';
      input.placeholder = 'Enter task to dispatch...';
      const btn = document.createElement('button');
      btn.className = 'dispatch-btn';
      btn.textContent = 'Dispatch';
      dispatch.append(input, btn);
      ficheTab.appendChild(dispatch);

      const submit = () => {
        if (input.value.trim()) {
          onDispatch(agent.id, input.value.trim());
          input.value = '';
        }
      };
      btn.addEventListener('click', submit);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') submit();
      });
    }
  }

  function renderMiiEditor(agent: BotAgent): void {
    const fallbackShirt = safeHex(ZONE_COLORS[agent.zone], DEFAULT_MII.shirtColor);
    const mii: MiiAppearance = {
      skinColor: safeHex(agent.mii?.skinColor, DEFAULT_MII.skinColor),
      shirtColor: safeHex(agent.mii?.shirtColor, fallbackShirt),
      hairStyle: HAIR_STYLES.includes(agent.mii?.hairStyle as HairStyle) ? (agent.mii!.hairStyle as HairStyle) : DEFAULT_MII.hairStyle,
      hairColor: safeHex(agent.mii?.hairColor, DEFAULT_MII.hairColor),
      accessory: ACCESSORIES.includes(agent.mii?.accessory as Accessory) ? (agent.mii!.accessory as Accessory) : DEFAULT_MII.accessory,
      expression: EXPRESSIONS.includes(agent.mii?.expression as Expression) ? (agent.mii!.expression as Expression) : DEFAULT_MII.expression,
    };

    miiTab.replaceChildren();

    const addSection = (label: string): HTMLElement => {
      const section = document.createElement('div');
      section.className = 'mii-section';
      const title = document.createElement('div');
      title.className = 'mii-label';
      title.textContent = label;
      section.appendChild(title);
      miiTab.appendChild(section);
      return section;
    };

    const addSwatches = (label: string, groupClass: string, colors: string[], current: string, onPick: (color: string) => void) => {
      const section = addSection(label);
      const group = document.createElement('div');
      group.className = `color-swatches ${groupClass}`;
      colors.forEach((color) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `swatch ${color === current ? 'active' : ''}`;
        btn.style.background = color;
        btn.dataset.color = color;
        btn.addEventListener('click', () => {
          group.querySelectorAll('.swatch').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          onPick(color);
        });
        group.appendChild(btn);
      });
      section.appendChild(group);
    };

    const addStyleButtons = <T extends string>(
      label: string,
      groupClass: string,
      values: T[],
      current: T,
      dataKey: string,
      onPick: (value: T) => void
    ) => {
      const section = addSection(label);
      const group = document.createElement('div');
      group.className = `style-buttons ${groupClass}`;
      values.forEach((value) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `style-btn ${value === current ? 'active' : ''}`;
        btn.dataset[dataKey] = value;
        btn.textContent = value;
        btn.addEventListener('click', () => {
          group.querySelectorAll('.style-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          onPick(value);
        });
        group.appendChild(btn);
      });
      section.appendChild(group);
    };

    const updateMii = (updates: Partial<MiiAppearance>) => {
      const newMii = { ...mii, ...updates };
      onUpdateAgent(agent.id, { mii: newMii });
    };

    addSwatches('Skin Tone', 'skin-swatches', SKIN_COLORS, mii.skinColor, (skinColor) => updateMii({ skinColor }));
    addSwatches('Shirt Color', 'shirt-swatches', SHIRT_COLORS, mii.shirtColor, (shirtColor) => updateMii({ shirtColor }));
    addStyleButtons('Hair Style', 'hair-buttons', HAIR_STYLES, mii.hairStyle, 'style', (hairStyle) => updateMii({ hairStyle }));
    addSwatches('Hair Color', 'hair-swatches', HAIR_COLORS, mii.hairColor, (hairColor) => updateMii({ hairColor }));
    addStyleButtons('Accessory', 'accessory-buttons', ACCESSORIES, mii.accessory, 'accessory', (accessory) => updateMii({ accessory }));
    addStyleButtons('Expression', 'expression-buttons', EXPRESSIONS, mii.expression, 'expression', (expression) => updateMii({ expression }));
  }

  function renderCrew(member: CrewMember): void {
    ficheTab.replaceChildren();
    appendFicheRow(ficheTab, 'Kind', ficheValue('human'));
    appendFicheRow(ficheTab, 'Group', ficheValue(member.group || 'crew'));
    appendFicheRow(ficheTab, 'Room', ficheValue(member.room || 'pont'));
    miiTab.replaceChildren();
    const note = document.createElement('p');
    note.className = 'crew-note';
    note.textContent = 'Crew members have no token quota and no Mii editor.';
    miiTab.appendChild(note);
  }

  return {
    show(agent: BotAgent, teamExploits = 0) {
      focusedAgentId = agent.id;
      title.textContent = agent.label;
      renderFiche(agent, teamExploits);
      renderMiiEditor(agent);
      panel.classList.remove('hidden');
    },
    showCrew(member: CrewMember) {
      focusedAgentId = member.id;
      title.textContent = member.label;
      renderCrew(member);
      panel.classList.remove('hidden');
    },
    hide() {
      focusedAgentId = null;
      panel.classList.add('hidden');
    },
  };
}

interface AssetItem {
  name: string;
  size: number;
  date: string;
  type: string;
}

function formatSize(size: number): string {
  if (size < 1024) return `${size} o`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} Ko`;
  return `${(size / (1024 * 1024)).toFixed(1)} Mo`;
}

export function createAssetsPanel(container: HTMLElement): void {
  const panel = document.createElement('div');
  panel.className = 'assets-panel hidden';
  panel.innerHTML = `
    <div class="assets-head">
      <strong>Assets</strong>
      <button type="button" class="assets-close" aria-label="Fermer">×</button>
    </div>
    <p class="assets-empty">Aucun fichier</p>
    <ul class="assets-list"></ul>
    <div class="assets-preview hidden">
      <canvas class="assets-canvas" width="320" height="220"></canvas>
      <p class="assets-preview-note"></p>
    </div>
  `;
  container.appendChild(panel);

  const list = panel.querySelector('.assets-list') as HTMLElement;
  const empty = panel.querySelector('.assets-empty') as HTMLElement;
  const preview = panel.querySelector('.assets-preview') as HTMLElement;
  const canvas = panel.querySelector('.assets-canvas') as HTMLCanvasElement;
  const note = panel.querySelector('.assets-preview-note') as HTMLElement;
  let previewStop: (() => void) | null = null;

  const closePreview = () => {
    previewStop?.();
    previewStop = null;
    preview.classList.add('hidden');
  };

  const open = async () => {
    panel.classList.remove('hidden');
    closePreview();
    list.replaceChildren();
    try {
      const response = await fetch('/api/assets', { cache: 'no-store' });
      const data = await response.json();
      const assets: AssetItem[] = Array.isArray(data?.assets) ? data.assets : [];
      empty.hidden = assets.length > 0;
      empty.textContent = assets.length > 0 ? '' : 'Aucun fichier';
      for (const asset of assets) {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'asset-row';
        const name = document.createElement('span');
        name.className = 'asset-name';
        name.textContent = asset.name;
        const meta = document.createElement('span');
        meta.className = 'asset-meta';
        meta.textContent = `${asset.type} · ${formatSize(asset.size)} · ${asset.date.slice(0, 10)}`;
        button.append(name, meta);
        button.addEventListener('click', () => {
          if (asset.type !== 'glb') {
            closePreview();
            preview.classList.remove('hidden');
            canvas.hidden = true;
            note.textContent = 'Aperçu disponible seulement pour les .glb';
            return;
          }
          canvas.hidden = false;
          note.textContent = asset.name;
          preview.classList.remove('hidden');
          previewStop?.();
          previewStop = previewGlb(canvas, `/api/assets/${encodeURIComponent(asset.name)}`);
        });
        item.appendChild(button);
        list.appendChild(item);
      }
    } catch {
      empty.hidden = false;
      empty.textContent = 'Liste indisponible';
    }
  };

  container.querySelector('.assets-toggle')?.addEventListener('click', () => {
    if (panel.classList.contains('hidden')) void open();
    else {
      closePreview();
      panel.classList.add('hidden');
    }
  });
  panel.querySelector('.assets-close')?.addEventListener('click', () => {
    closePreview();
    panel.classList.add('hidden');
  });
}

function previewGlb(canvas: HTMLCanvasElement, url: string): () => void {
  let stopped = false;
  let frame = 0;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setClearColor(0x0b1220, 1);
  renderer.setSize(canvas.clientWidth || 320, canvas.clientHeight || 220, false);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, (canvas.clientWidth || 320) / (canvas.clientHeight || 220), 0.1, 100);
  camera.position.set(2.4, 1.6, 2.8);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.1));
  const loader = new GLTFLoader();
  loader.load(url, (gltf) => {
    if (stopped) return;
    scene.add(gltf.scene);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const center = box.getCenter(new THREE.Vector3());
    gltf.scene.position.sub(center);
  });
  const tick = () => {
    if (stopped) return;
    scene.rotation.y += 0.01;
    renderer.render(scene, camera);
    frame = requestAnimationFrame(tick);
  };
  tick();
  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
    renderer.dispose();
  };
}
