import type { BotAgent, FleetCounts, AggregateQuota, SceneNode, CameraPreset } from '@/types';
import { CAMERA_PRESETS } from '@/types';

export function createTopBar(container: HTMLElement): {
  update: (counts: FleetCounts, quota: AggregateQuota) => void;
} {
  const bar = document.createElement('div');
  bar.className = 'top-bar';
  bar.innerHTML = `
    <div class="top-bar-title">Bureau 3D - Fleet Supervision</div>
    <div class="top-bar-stats">
      <span class="stat active"><span class="count">0</span> Active</span>
      <span class="stat idle"><span class="count">0</span> Idle</span>
      <span class="stat blocked"><span class="count">0</span> Blocked</span>
      <span class="quota-bar"><div class="quota-fill"></div><span class="quota-text">0%</span></span>
    </div>
  `;
  container.appendChild(bar);

  const activeCount = bar.querySelector('.stat.active .count') as HTMLElement;
  const idleCount = bar.querySelector('.stat.idle .count') as HTMLElement;
  const blockedCount = bar.querySelector('.stat.blocked .count') as HTMLElement;
  const quotaFill = bar.querySelector('.quota-fill') as HTMLElement;
  const quotaText = bar.querySelector('.quota-text') as HTMLElement;

  return {
    update(counts: FleetCounts, quota: AggregateQuota) {
      activeCount.textContent = String(counts.active);
      idleCount.textContent = String(counts.idle);
      blockedCount.textContent = String(counts.blocked);
      quotaFill.style.width = `${Math.min(quota.percentage, 100)}%`;
      quotaText.textContent = `${quota.percentage.toFixed(1)}%`;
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
  onSelect: (id: string) => void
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

export function createInspectorPanel(container: HTMLElement): {
  show: (agent: BotAgent, onDispatch: (task: string) => void) => void;
  hide: () => void;
} {
  const panel = document.createElement('div');
  panel.className = 'inspector-panel hidden';
  panel.innerHTML = `
    <div class="inspector-header">
      <span class="inspector-title"></span>
      <button class="close-btn">×</button>
    </div>
    <div class="inspector-content"></div>
  `;

  const closeBtn = panel.querySelector('.close-btn') as HTMLElement;
  const title = panel.querySelector('.inspector-title') as HTMLElement;
  const content = panel.querySelector('.inspector-content') as HTMLElement;

  closeBtn.addEventListener('click', () => panel.classList.add('hidden'));
  container.appendChild(panel);

  return {
    show(agent: BotAgent, onDispatch: (task: string) => void) {
      title.textContent = agent.label;
      const quotaPercent = (agent.tokenQuota.used / agent.tokenQuota.limit) * 100;

      content.innerHTML = `
        <div class="inspector-row">
          <span class="label">Status:</span>
          <span class="value status-${agent.status}">${agent.status}</span>
        </div>
        <div class="inspector-row">
          <span class="label">Zone:</span>
          <span class="value">${agent.zone}</span>
        </div>
        <div class="inspector-row">
          <span class="label">Origin:</span>
          <span class="value">${agent.origin}</span>
        </div>
        <div class="inspector-row">
          <span class="label">Activity:</span>
          <span class="value">${agent.activity}</span>
        </div>
        <div class="inspector-row">
          <span class="label">Current Task:</span>
          <span class="value">${agent.currentTask || 'None'}</span>
        </div>
        <div class="inspector-row">
          <span class="label">Last Thought:</span>
          <span class="value thought">${agent.lastThought || 'None'}</span>
        </div>
        <div class="inspector-row">
          <span class="label">Token Quota:</span>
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

      if (agent.status === 'idle') {
        const input = content.querySelector('.dispatch-input') as HTMLInputElement;
        const btn = content.querySelector('.dispatch-btn') as HTMLButtonElement;

        btn.addEventListener('click', () => {
          if (input.value.trim()) {
            onDispatch(input.value.trim());
            input.value = '';
          }
        });

        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && input.value.trim()) {
            onDispatch(input.value.trim());
            input.value = '';
          }
        });
      }

      panel.classList.remove('hidden');
    },
    hide() {
      panel.classList.add('hidden');
    },
  };
}
