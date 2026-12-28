import type { BotAgent, FleetCounts, AggregateQuota, SceneNode, CameraPreset, MiiAppearance, HairStyle, Accessory, Expression } from '@/types';
import { CAMERA_PRESETS, DEFAULT_MII, ZONE_COLORS } from '@/types';

export type CameraMode = 'orbit' | 'freefly';

export function createTopBar(
  container: HTMLElement,
  onCameraModeChange?: (mode: CameraMode) => void
): {
  update: (counts: FleetCounts, quota: AggregateQuota, source?: 'neon' | 'example') => void;
} {
  const bar = document.createElement('div');
  bar.className = 'top-bar';
  bar.innerHTML = `
    <div class="top-bar-title">Bureau 3D - Fleet Supervision</div>
    <div class="camera-mode-toggle" role="group" aria-label="Camera mode">
      <button type="button" class="mode-btn active" data-mode="orbit">Orbit</button>
      <button type="button" class="mode-btn" data-mode="freefly">Libre</button>
    </div>
    <div class="top-bar-stats">
      <span class="stat active"><span class="count">0</span> Active</span>
      <span class="stat idle"><span class="count">0</span> Idle</span>
      <span class="stat blocked"><span class="count">0</span> Blocked</span>
      <span class="quota-bar"><div class="quota-fill"></div><span class="quota-text">0%</span></span>
      <span class="source-pill demo">Demo</span>
    </div>
  `;
  container.appendChild(bar);

  const modeButtons = bar.querySelectorAll('.mode-btn');
  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn as HTMLElement).dataset.mode as CameraMode;
      modeButtons.forEach((b) => b.classList.toggle('active', b === btn));
      onCameraModeChange?.(mode);
    });
  });

  const activeCount = bar.querySelector('.stat.active .count') as HTMLElement;
  const idleCount = bar.querySelector('.stat.idle .count') as HTMLElement;
  const blockedCount = bar.querySelector('.stat.blocked .count') as HTMLElement;
  const quotaFill = bar.querySelector('.quota-fill') as HTMLElement;
  const quotaText = bar.querySelector('.quota-text') as HTMLElement;
  const sourcePill = bar.querySelector('.source-pill') as HTMLElement;

  return {
    update(counts: FleetCounts, quota: AggregateQuota, source: 'neon' | 'example' = 'example') {
      activeCount.textContent = String(counts.active);
      idleCount.textContent = String(counts.idle);
      blockedCount.textContent = String(counts.blocked);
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
  setRaised: (raised: boolean) => void;
} {
  const hint = document.createElement('div');
  hint.className = 'freefly-hint hidden';
  hint.textContent = 'WASD/ZQSD · Clic droit regarder · Q/E haut/bas · Molette avancer';
  container.appendChild(hint);

  return {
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
      item.innerHTML = `
        <input type="checkbox" ${node.visible ? 'checked' : ''}>
        <span class="node-name">${node.name}</span>
      `;
      const checkbox = item.querySelector('input') as HTMLInputElement;
      checkbox.addEventListener('change', () => onToggle(node.name, checkbox.checked));
      content.appendChild(item);
    });
  };

  update(nodes);
  container.appendChild(panel);

  return { update };
}

export function createFleetList(
  container: HTMLElement,
  onSelect: (id: string) => void,
  onFocus: (id: string) => void
): {
  update: (agents: BotAgent[], selectedId: string | null) => void;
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
    update(agents: BotAgent[], selectedId: string | null) {
      const existingIds = new Set(itemElements.keys());

      agents.forEach((agent) => {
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

        item.className = `fleet-item status-${agent.status} ${agent.id === selectedId ? 'selected' : ''}`;
        const labelEl = item.querySelector('.agent-label') as HTMLElement;
        const zoneEl = item.querySelector('.agent-zone') as HTMLElement;
        labelEl.textContent = agent.label;
        zoneEl.textContent = agent.zone;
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
  onFocus: (agentId: string) => void
): {
  show: (agent: BotAgent) => void;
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

  closeBtn.addEventListener('click', () => panel.classList.add('hidden'));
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

  function renderFiche(agent: BotAgent): void {
    const quotaPercent = (agent.tokenQuota.used / agent.tokenQuota.limit) * 100;

    ficheTab.innerHTML = `
      <div class="fiche-row">
        <span class="fiche-label">Status</span>
        <span class="fiche-value status-badge status-${agent.status}">${agent.status}</span>
      </div>
      <div class="fiche-row">
        <span class="fiche-label">Zone</span>
        <span class="fiche-value">${agent.zone}</span>
      </div>
      <div class="fiche-row">
        <span class="fiche-label">Origin</span>
        <span class="fiche-value">${agent.origin}</span>
      </div>
      <div class="fiche-row">
        <span class="fiche-label">Bio</span>
        <input type="text" class="fiche-input bio-input" value="${agent.bio || ''}" placeholder="Role description...">
      </div>
      <div class="fiche-row">
        <span class="fiche-label">Activity</span>
        <span class="fiche-value">${agent.activity}</span>
      </div>
      <div class="fiche-row">
        <span class="fiche-label">Current Task</span>
        <span class="fiche-value">${agent.currentTask || 'None'}</span>
      </div>
      <div class="fiche-row">
        <span class="fiche-label">Last Thought</span>
        <span class="fiche-value thought">${agent.lastThought || 'None'}</span>
      </div>
      ${
        agent.usageShare !== undefined
          ? `
      <div class="fiche-row">
        <span class="fiche-label">Usage semaine</span>
        <span class="fiche-value">${agent.usageShare}% de l'usage semaine</span>
      </div>
      `
          : ''
      }
      <div class="fiche-row">
        <span class="fiche-label">Token Quota</span>
        <div class="token-bar">
          <div class="token-fill" style="width: ${quotaPercent}%"></div>
          <span class="token-text">${agent.tokenQuota.used.toLocaleString()} / ${agent.tokenQuota.limit.toLocaleString()}</span>
        </div>
      </div>
      ${
        agent.status === 'idle'
          ? `
        <div class="dispatch-section">
          <input type="text" class="dispatch-input" placeholder="Enter task to dispatch...">
          <button class="dispatch-btn">Dispatch</button>
        </div>
      `
          : ''
      }
    `;

    const bioInput = ficheTab.querySelector('.bio-input') as HTMLInputElement;
    bioInput?.addEventListener('change', () => {
      onUpdateAgent(agent.id, { bio: bioInput.value });
    });

    if (agent.status === 'idle') {
      const input = ficheTab.querySelector('.dispatch-input') as HTMLInputElement;
      const btn = ficheTab.querySelector('.dispatch-btn') as HTMLButtonElement;

      btn?.addEventListener('click', () => {
        if (input.value.trim()) {
          onDispatch(agent.id, input.value.trim());
          input.value = '';
        }
      });

      input?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && input.value.trim()) {
          onDispatch(agent.id, input.value.trim());
          input.value = '';
        }
      });
    }
  }

  function renderMiiEditor(agent: BotAgent): void {
    const mii = agent.mii || { ...DEFAULT_MII, shirtColor: ZONE_COLORS[agent.zone] || DEFAULT_MII.shirtColor };

    miiTab.innerHTML = `
      <div class="mii-section">
        <div class="mii-label">Skin Tone</div>
        <div class="color-swatches skin-swatches">
          ${SKIN_COLORS.map((c) => `<button class="swatch ${c === mii.skinColor ? 'active' : ''}" style="background:${c}" data-color="${c}"></button>`).join('')}
        </div>
      </div>
      <div class="mii-section">
        <div class="mii-label">Shirt Color</div>
        <div class="color-swatches shirt-swatches">
          ${SHIRT_COLORS.map((c) => `<button class="swatch ${c === mii.shirtColor ? 'active' : ''}" style="background:${c}" data-color="${c}"></button>`).join('')}
        </div>
      </div>
      <div class="mii-section">
        <div class="mii-label">Hair Style</div>
        <div class="style-buttons hair-buttons">
          ${HAIR_STYLES.map((s) => `<button class="style-btn ${s === mii.hairStyle ? 'active' : ''}" data-style="${s}">${s}</button>`).join('')}
        </div>
      </div>
      <div class="mii-section">
        <div class="mii-label">Hair Color</div>
        <div class="color-swatches hair-swatches">
          ${HAIR_COLORS.map((c) => `<button class="swatch ${c === mii.hairColor ? 'active' : ''}" style="background:${c}" data-color="${c}"></button>`).join('')}
        </div>
      </div>
      <div class="mii-section">
        <div class="mii-label">Accessory</div>
        <div class="style-buttons accessory-buttons">
          ${ACCESSORIES.map((a) => `<button class="style-btn ${a === mii.accessory ? 'active' : ''}" data-accessory="${a}">${a}</button>`).join('')}
        </div>
      </div>
      <div class="mii-section">
        <div class="mii-label">Expression</div>
        <div class="style-buttons expression-buttons">
          ${EXPRESSIONS.map((e) => `<button class="style-btn ${e === mii.expression ? 'active' : ''}" data-expression="${e}">${e}</button>`).join('')}
        </div>
      </div>
    `;

    const updateMii = (updates: Partial<MiiAppearance>) => {
      const newMii = { ...mii, ...updates };
      onUpdateAgent(agent.id, { mii: newMii });
    };

    miiTab.querySelectorAll('.skin-swatches .swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        miiTab.querySelectorAll('.skin-swatches .swatch').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        updateMii({ skinColor: (btn as HTMLElement).dataset.color! });
      });
    });

    miiTab.querySelectorAll('.shirt-swatches .swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        miiTab.querySelectorAll('.shirt-swatches .swatch').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        updateMii({ shirtColor: (btn as HTMLElement).dataset.color! });
      });
    });

    miiTab.querySelectorAll('.hair-buttons .style-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        miiTab.querySelectorAll('.hair-buttons .style-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        updateMii({ hairStyle: (btn as HTMLElement).dataset.style as HairStyle });
      });
    });

    miiTab.querySelectorAll('.hair-swatches .swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        miiTab.querySelectorAll('.hair-swatches .swatch').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        updateMii({ hairColor: (btn as HTMLElement).dataset.color! });
      });
    });

    miiTab.querySelectorAll('.accessory-buttons .style-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        miiTab.querySelectorAll('.accessory-buttons .style-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        updateMii({ accessory: (btn as HTMLElement).dataset.accessory as Accessory });
      });
    });

    miiTab.querySelectorAll('.expression-buttons .style-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        miiTab.querySelectorAll('.expression-buttons .style-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        updateMii({ expression: (btn as HTMLElement).dataset.expression as Expression });
      });
    });
  }

  return {
    show(agent: BotAgent) {
      focusedAgentId = agent.id;
      title.textContent = agent.label;
      renderFiche(agent);
      renderMiiEditor(agent);
      panel.classList.remove('hidden');
    },
    hide() {
      focusedAgentId = null;
      panel.classList.add('hidden');
    },
  };
}
