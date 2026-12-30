import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  applyEvent,
  cleanThought,
  emissiveIntensity,
  poleHex,
  type FleetSnapshot,
  type StreamBot,
  type StreamDispatch,
  type StreamEvent,
} from '../../stream/schema';
import { reconnectDelay } from '../demo/demoMode';

export interface LiveSceneHost {
  getScene: () => THREE.Scene;
  getCamera: () => THREE.Camera;
  getCanvas: () => HTMLCanvasElement;
  addFrameListener: (listener: (time: number, dt: number) => void) => void;
}

export interface LiveBindingOptions {
  host: LiveSceneHost;
  overlay: HTMLElement;
  glbUrl?: string;
  snapshotUrl?: string;
  streamUrl?: string;
}

interface BoundBot {
  id: string;
  object: THREE.Object3D;
  material: THREE.MeshStandardMaterial | null;
}

const DEFAULT_GLB = '/models/fleet-stream.glb';
const DEFAULT_SNAPSHOT = '/api/fleet/snapshot';
const DEFAULT_STREAM = '/api/fleet/stream?mode=delta';

function botIdFromNodeName(name: string): string | null {
  const match = name.match(/^bot[:_]?(.+)$/i);
  return match?.[1] ? match[1] : null;
}

function worldAnchor(object: THREE.Object3D): THREE.Vector3 {
  const box = new THREE.Box3().setFromObject(object);
  if (!box.isEmpty()) return box.getCenter(new THREE.Vector3());
  const world = new THREE.Vector3();
  object.getWorldPosition(world);
  return world;
}

export class LiveBinding {
  private host: LiveSceneHost;
  private overlay: HTMLElement;
  private glbUrl: string;
  private snapshotUrl: string;
  private streamUrl: string;
  private root = new THREE.Group();
  private bots = new Map<string, BoundBot>();
  private arrows = new Map<string, THREE.Group>();
  private bubbles = new Map<string, HTMLElement>();
  private snapshot: FleetSnapshot | null = null;
  private source: EventSource | null = null;
  private enabled = false;
  private demoMode = false;
  private thoughtTouched = new Map<string, number>();
  private loader = new GLTFLoader();
  private hud: HTMLElement;
  private badge: HTMLElement;
  private loaded = false;
  private reconnectAttempt = 0;
  private reconnectTimer = 0;
  private demoTimer = 0;
  private demoPass = 0;
  private sawDelta = false;
  private fallbackTimer = 0;

  constructor(options: LiveBindingOptions) {
    this.host = options.host;
    this.overlay = options.overlay;
    this.glbUrl = options.glbUrl ?? DEFAULT_GLB;
    this.snapshotUrl = options.snapshotUrl ?? DEFAULT_SNAPSHOT;
    this.streamUrl = options.streamUrl ?? DEFAULT_STREAM;
    this.root.name = 'FleetStreamRoot';
    this.root.visible = false;
    this.host.getScene().add(this.root);

    this.hud = document.createElement('div');
    this.hud.className = 'fleet-stream-hud hidden';
    this.hud.setAttribute('aria-live', 'polite');
    this.overlay.appendChild(this.hud);

    this.badge = document.createElement('div');
    this.badge.className = 'demo-badge hidden';
    this.badge.textContent = 'Démo';
    this.overlay.appendChild(this.badge);

    this.host.addFrameListener((time) => this.tick(time));
    document.addEventListener('visibilitychange', this.handleVisibility);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  async setEnabled(enabled: boolean): Promise<void> {
    this.enabled = enabled;
    this.root.visible = enabled;
    this.hud.classList.toggle('hidden', !enabled);
    this.bubbles.forEach((bubble) => bubble.classList.toggle('hidden', !enabled));
    if (!enabled) {
      this.stopDemoLoop();
      this.badge.classList.add('hidden');
      this.demoMode = false;
      this.disconnect();
      return;
    }
    if (!this.loaded) {
      await this.loadGlb();
    }
    this.sawDelta = false;
    await this.refreshSnapshot();
    this.connect();
    this.scheduleDemoFallback();
  }

  setDemoPresentation(enabled: boolean): void {
    this.overlay.classList.toggle('demo-mode', enabled);
  }

  private scheduleDemoFallback(): void {
    window.clearTimeout(this.fallbackTimer);
    const empty = !this.snapshot || this.snapshot.bots.length === 0;
    if (empty) {
      this.startDemoLoop();
      return;
    }
    this.fallbackTimer = window.setTimeout(() => {
      if (!this.enabled || this.sawDelta) return;
      this.startDemoLoop();
    }, 2500);
  }

  private startDemoLoop(): void {
    if (!this.enabled || this.demoMode) return;
    this.demoMode = true;
    this.badge.classList.remove('hidden');
    this.playDemoPass();
  }

  private stopDemoLoop(): void {
    window.clearTimeout(this.demoTimer);
    window.clearTimeout(this.fallbackTimer);
    this.demoTimer = 0;
    this.fallbackTimer = 0;
  }

  private playDemoPass(): void {
    if (!this.enabled || !this.demoMode) return;
    if (!this.snapshot) return;
    this.demoPass += 1;
    const stamp = Date.now() + this.demoPass;
    this.snapshot = { ...this.snapshot, dispatches: [] };
    this.applySnapshot(this.snapshot, this.snapshot);
    const steps: StreamEvent[][] = [
      [
        { type: 'status', botId: 'Bot_02', ts: new Date(stamp).toISOString(), payload: { status: 'working' } },
        { type: 'thought', botId: 'Bot_02', ts: new Date(stamp + 1).toISOString(), payload: { thought: 'Taking the relay' } },
      ],
      [
        { type: 'status', botId: 'Bot_04', ts: new Date(stamp + 2).toISOString(), payload: { status: 'idle' } },
        { type: 'thought', botId: 'Bot_04', ts: new Date(stamp + 3).toISOString(), payload: { thought: 'API call cleared' } },
      ],
      [
        { type: 'status', botId: 'Bot_07', ts: new Date(stamp + 4).toISOString(), payload: { status: 'working' } },
        { type: 'thought', botId: 'Bot_07', ts: new Date(stamp + 5).toISOString(), payload: { thought: 'Back online' } },
      ],
      [
        { type: 'dispatch', botId: 'Bot_04', ts: new Date(stamp + 6).toISOString(), payload: { from: 'Bot_04', to: 'Bot_02', task: 'Pass the watch' } },
      ],
    ];
    steps.forEach((group, index) => {
      window.setTimeout(() => {
        if (!this.enabled || !this.demoMode || !this.snapshot) return;
        const previous = this.snapshot;
        this.snapshot = group.reduce((current, event) => applyEvent(current, event), this.snapshot);
        this.applySnapshot(this.snapshot, previous);
      }, 1100 * (index + 1));
    });
    this.demoTimer = window.setTimeout(() => this.playDemoPass(), 7200);
  }

  dispose(): void {
    this.disconnect();
    this.stopDemoLoop();
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.host.getScene().remove(this.root);
    this.hud.remove();
    this.badge.remove();
    this.bubbles.forEach((bubble) => bubble.remove());
    this.bubbles.clear();
  }

  private async loadGlb(): Promise<void> {
    try {
      const gltf = await this.loader.loadAsync(this.glbUrl);
      gltf.scene.traverse((child) => {
        if (child.name.startsWith('dispatch')) {
          child.visible = false;
          return;
        }
        const id = botIdFromNodeName(child.name) ?? (typeof child.userData?.name === 'string' ? botIdFromNodeName(child.userData.name) : null);
        if (!id) return;
        const material = this.cloneMaterial(child);
        this.bots.set(id, { id, object: child, material });
      });
      this.root.add(gltf.scene);
      this.loaded = true;
    } catch (error) {
      console.warn('Fleet stream GLB unavailable, using snapshot markers', error);
      this.loaded = true;
    }
  }

  private cloneMaterial(object: THREE.Object3D): THREE.MeshStandardMaterial | null {
    let found: THREE.MeshStandardMaterial | null = null;
    object.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || found) return;
      const source = Array.isArray(child.material) ? child.material[0] : child.material;
      const material = source instanceof THREE.MeshStandardMaterial
        ? source.clone()
        : new THREE.MeshStandardMaterial({ color: 0x94a3b8 });
      child.material = material;
      found = material;
    });
    if (!found && object instanceof THREE.Mesh) {
      const material = new THREE.MeshStandardMaterial({ color: 0x94a3b8 });
      object.material = material;
      found = material;
    }
    return found;
  }

  private async refreshSnapshot(): Promise<void> {
    try {
      const response = await fetch(this.snapshotUrl, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const snapshot = (await response.json()) as FleetSnapshot;
      if (!snapshot || !Array.isArray(snapshot.bots)) throw new Error('Invalid snapshot');
      const previous = this.snapshot;
      this.snapshot = snapshot;
      this.applySnapshot(snapshot, previous);
    } catch (error) {
      console.warn('Fleet snapshot unavailable, trying static example', error);
      try {
        const fallback = await fetch('/data/fleet-stream.example.json', { cache: 'no-store' });
        const snapshot = (await fallback.json()) as FleetSnapshot;
        const previous = this.snapshot;
        this.snapshot = snapshot;
        this.applySnapshot(snapshot, previous);
      } catch {
        console.warn('Static fleet stream snapshot unavailable');
      }
      this.startDemoLoop();
    }
  }

  private connect(): void {
    this.disconnect(false);
    try {
      this.source = new EventSource(this.streamUrl);
    } catch {
      this.source = null;
      this.scheduleReconnect();
      return;
    }

    this.source.onopen = () => {
      this.reconnectAttempt = 0;
    };

    this.source.addEventListener('snapshot', (event) => {
      if (this.demoMode) return;
      try {
        const snapshot = JSON.parse((event as MessageEvent).data) as FleetSnapshot;
        const previous = this.snapshot;
        this.snapshot = snapshot;
        this.applySnapshot(snapshot, previous);
        if (!snapshot.bots.length) this.startDemoLoop();
      } catch {
        console.warn('Invalid fleet stream snapshot');
      }
    });

    this.source.addEventListener('delta', (event) => {
      try {
        const delta = JSON.parse((event as MessageEvent).data) as StreamEvent;
        if (!this.snapshot) return;
        this.sawDelta = true;
        if (this.demoMode) {
          this.demoMode = false;
          this.stopDemoLoop();
          this.badge.classList.add('hidden');
        }
        const previous = this.snapshot;
        this.snapshot = applyEvent(this.snapshot, delta);
        this.applySnapshot(this.snapshot, previous);
      } catch {
        console.warn('Invalid fleet stream delta');
      }
    });

    this.source.onerror = () => {
      this.disconnect(false);
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (!this.enabled) return;
    window.clearTimeout(this.reconnectTimer);
    const delay = reconnectDelay(this.reconnectAttempt);
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      if (this.enabled) this.connect();
    }, delay);
  }

  private handleVisibility = (): void => {
    if (!this.enabled || document.visibilityState !== 'visible') return;
    if (!this.source || this.source.readyState === EventSource.CLOSED) {
      this.reconnectAttempt = 0;
      this.connect();
    }
  };

  private disconnect(clearTimer = true): void {
    if (clearTimer) window.clearTimeout(this.reconnectTimer);
    this.source?.close();
    this.source = null;
  }

  private applySnapshot(snapshot: FleetSnapshot, previousSnapshot: FleetSnapshot | null): void {
    const previous = new Map((previousSnapshot?.bots ?? []).map((bot) => [bot.id, bot]));
    const now = performance.now();
    for (const bot of snapshot.bots) {
      this.ensureBot(bot);
      this.paintBot(bot);
      const before = previous.get(bot.id);
      if (before && (before.thought !== bot.thought || before.status !== bot.status)) {
        this.thoughtTouched.set(bot.id, now);
      }
      this.paintBubble(bot);
    }
    this.syncDispatches(snapshot.dispatches);
    this.hud.textContent = `${this.demoMode ? 'Démo · ' : ''}${snapshot.bots.length} bots · ${snapshot.dispatches.length} dispatch`;
  }

  private ensureBot(bot: StreamBot): BoundBot {
    const existing = this.bots.get(bot.id);
    if (existing) return existing;

    const extras = this.readExtras(bot.id);
    const geometry = new THREE.SphereGeometry(0.28, 16, 12);
    const material = new THREE.MeshStandardMaterial({
      color: poleHex(bot.color),
      emissive: poleHex(bot.color),
      emissiveIntensity: emissiveIntensity(bot.status),
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `bot:${bot.id}`;
    mesh.position.set(0, 0.9, 0);
    mesh.userData = { ...extras, ...bot };
    this.root.add(mesh);
    const bound = { id: bot.id, object: mesh, material };
    this.bots.set(bot.id, bound);
    return bound;
  }

  private readExtras(botId: string): Record<string, unknown> {
    const bound = this.bots.get(botId);
    if (!bound) return {};
    const data = { ...bound.object.userData };
    bound.object.traverse((child) => {
      Object.assign(data, child.userData);
    });
    return data;
  }

  private paintBot(bot: StreamBot): void {
    const bound = this.ensureBot(bot);
    const extras = this.readExtras(bot.id);
    bound.object.userData = {
      ...extras,
      status: bot.status,
      task: bot.task,
      thought: bot.thought,
      pole: bot.pole,
      color: bot.color,
    };
    const hex = poleHex(bot.color ?? (typeof extras.color === 'string' ? extras.color : null));
    if (bound.material) {
      bound.material.color.set(hex);
      bound.material.emissive.set(hex);
      bound.material.emissiveIntensity = emissiveIntensity(bot.status);
      bound.material.needsUpdate = true;
    }
  }

  private paintBubble(bot: StreamBot): void {
    const thought = cleanThought(bot.thought);
    let bubble = this.bubbles.get(bot.id);
    if (!thought) {
      bubble?.classList.add('hidden');
      return;
    }
    if (!bubble) {
      bubble = document.createElement('div');
      bubble.className = 'fleet-stream-bubble';
      this.overlay.appendChild(bubble);
      this.bubbles.set(bot.id, bubble);
    }
    const recent = [...this.thoughtTouched.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id]) => id);
    const visible = this.enabled && recent.includes(bot.id);
    bubble.classList.toggle('hidden', !visible);
    bubble.dataset.status = bot.status;
    bubble.textContent = `${bot.label}: ${thought}`;
  }

  private syncDispatches(dispatches: StreamDispatch[]): void {
    const keep = new Set(dispatches.map((dispatch) => dispatch.id));
    for (const [id, arrow] of this.arrows) {
      if (!keep.has(id)) {
        this.root.remove(arrow);
        this.arrows.delete(id);
      }
    }
    for (const dispatch of dispatches) {
      if (this.arrows.has(dispatch.id)) continue;
      const from = this.bots.get(dispatch.from)?.object;
      const to = this.bots.get(dispatch.to)?.object;
      if (!from || !to) continue;
      const arrow = this.makeArrow(from, to);
      arrow.name = `dispatch:${dispatch.from}->${dispatch.to}`;
      this.root.add(arrow);
      this.arrows.set(dispatch.id, arrow);
    }
  }

  private makeArrow(from: THREE.Object3D, to: THREE.Object3D): THREE.Group {
    const group = new THREE.Group();
    const start = new THREE.Vector3();
    const end = new THREE.Vector3();
    start.copy(worldAnchor(from));
    end.copy(worldAnchor(to));
    start.y += 1.35;
    end.y += 1.35;
    const direction = end.clone().sub(start);
    const length = Math.max(direction.length(), 0.001);
    const material = new THREE.MeshStandardMaterial({
      color: 0xf5d76e,
      emissive: 0xf5d76e,
      emissiveIntensity: 1.1,
      depthTest: false,
      depthWrite: false,
    });
    const headLength = Math.min(1.7, Math.max(1.15, length * 0.28));
    const shaftLength = Math.max(length - headLength, 0.2);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, shaftLength, 8), material);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.78, headLength, 16), material);
    shaft.position.y = shaftLength / 2;
    head.position.y = shaftLength + headLength / 2;
    group.add(shaft);
    group.add(head);
    group.position.copy(start);
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    group.userData.length = length;
    group.renderOrder = 20;
    shaft.renderOrder = 20;
    head.renderOrder = 20;
    return group;
  }

  private tick(time: number): void {
    if (!this.enabled) return;
    const camera = this.host.getCamera();
    const canvas = this.host.getCanvas();
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    this.arrows.forEach((arrow) => {
      const pulse = 0.85 + Math.sin(time * 4) * 0.15;
      arrow.scale.setScalar(pulse);
    });

    this.bots.forEach((bound, id) => {
      const bubble = this.bubbles.get(id);
      if (!bubble || bubble.classList.contains('hidden')) return;
      const world = worldAnchor(bound.object);
      world.y += this.demoMode || this.overlay.classList.contains('demo-mode') ? 2.35 : 1.15;
      world.project(camera);
      const half = Math.max(bubble.offsetWidth / 2, 72);
      const x = Math.min(Math.max((world.x * 0.5 + 0.5) * width, half + 8), width - half - 8);
      const y = Math.min(Math.max((-world.y * 0.5 + 0.5) * height, 132), height - 96);
      bubble.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -140%)`;
      bubble.style.opacity = world.z < 1 ? '1' : '0';
    });
  }
}

export function createLiveToggle(
  container: HTMLElement,
  onToggle: (enabled: boolean) => void
): { setEnabled: (enabled: boolean) => void } {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mode-btn fleet-stream-toggle';
  button.textContent = 'Flux live';
  button.setAttribute('aria-pressed', 'false');
  container.appendChild(button);

  const setEnabled = (enabled: boolean) => {
    button.classList.toggle('active', enabled);
    button.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  };

  button.addEventListener('click', () => {
    const next = button.getAttribute('aria-pressed') !== 'true';
    setEnabled(next);
    onToggle(next);
  });

  return { setEnabled };
}
