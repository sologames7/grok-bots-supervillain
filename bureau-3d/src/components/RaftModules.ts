import * as THREE from 'three';
import type { BotAgent, PoleColor } from '@/types';
import { POLE_COLORS, isPoleColor, poleHex } from '@/types';

const COLOR_ORDER: PoleColor[] = ['violet', 'blue', 'orange', 'cyan', 'red', 'yellow', 'green'];
const MAX_PLANKS = 320;
const MAX_POSTS = 64;
const PLANK_W = 0.92;
const PLANK_D = 0.34;
const CELL = 1.18;
const DECK_Y = 0.5;
const STAND_Y = 0.62;
const GROW_MS = 700;

const SLOTS: Array<{ x: number; z: number }> = [
  { x: -6.7, z: -5.2 },
  { x: 6.7, z: -5.2 },
  { x: -6.8, z: 0.4 },
  { x: 6.8, z: 0.4 },
  { x: -6.7, z: 5.6 },
  { x: 6.7, z: 5.6 },
  { x: 0, z: 12.1 },
];

interface Station {
  agentId: string;
  position: [number, number, number];
}

interface ModuleState {
  pole: string;
  color: PoleColor;
  count: number;
  stations: Station[];
}

export interface RaftStats {
  modules: number;
  cradle: boolean;
  posts: Record<string, number>;
}

function labelSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(8, 14, 22, 0.88)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 496, 80, 16);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.font = 'bold 34px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 50, 470);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false })
  );
  sprite.scale.set(4.4, 0.82, 1);
  return sprite;
}

function moduleColor(agents: BotAgent[]): PoleColor {
  const found = agents.find((agent) => isPoleColor(agent.color));
  return found && isPoleColor(found.color) ? found.color : 'violet';
}

export class RaftModules {
  readonly group = new THREE.Group();
  private planks: THREE.InstancedMesh;
  private posts: THREE.InstancedMesh;
  private labels = new THREE.Group();
  private cradle = new THREE.Group();
  private cradleRing: THREE.Mesh;
  private stations = new Map<string, [number, number, number]>();
  private modules: ModuleState[] = [];
  private previousCounts = new Map<string, number>();
  private growStarted = 0;
  private growing = false;
  private cradlePulse = 0;
  private cradleAnchor: [number, number, number] = [0, STAND_Y, 8.8];
  private hasCradle = false;
  private dummy = new THREE.Object3D();
  private plankCount = 0;
  private postCount = 0;

  constructor() {
    this.group.name = 'RaftModules';
    const plankMaterial = new THREE.MeshStandardMaterial({ roughness: 0.84, metalness: 0.03 });
    this.planks = new THREE.InstancedMesh(new THREE.BoxGeometry(PLANK_W, 0.08, PLANK_D), plankMaterial, MAX_PLANKS);
    this.planks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.planks.castShadow = false;
    this.planks.receiveShadow = true;
    this.planks.frustumCulled = false;

    const postMaterial = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.05 });
    this.posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.09, 0.42, 6), postMaterial, MAX_POSTS);
    this.posts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.posts.frustumCulled = false;

    this.cradleRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.035, 6, 20),
      new THREE.MeshBasicMaterial({ color: 0xf2d28a, transparent: true, opacity: 0.85 })
    );
    this.cradleRing.rotation.x = Math.PI / 2;

    this.group.add(this.planks, this.posts, this.labels, this.cradle);
    this.cradle.visible = false;
  }

  sync(agents: BotAgent[]): void {
    const active = agents.filter((agent) => agent.status !== 'archived' && agent.pole);
    const grouped = new Map<string, BotAgent[]>();
    for (const agent of active) {
      const pole = agent.pole!;
      const list = grouped.get(pole) ?? [];
      list.push(agent);
      grouped.set(pole, list);
    }

    const poles = [...grouped.keys()].sort((a, b) => {
      const colorA = COLOR_ORDER.indexOf(moduleColor(grouped.get(a)!));
      const colorB = COLOR_ORDER.indexOf(moduleColor(grouped.get(b)!));
      return colorA - colorB || a.localeCompare(b);
    });

    const grew = poles.some((pole) => (grouped.get(pole)?.length ?? 0) > (this.previousCounts.get(pole) ?? 0));
    if (grew && this.previousCounts.size > 0) {
      this.growing = true;
      this.growStarted = performance.now();
    }

    this.modules = [];
    this.stations.clear();
    this.clearLabels();
    this.plankCount = 0;
    this.postCount = 0;

    poles.forEach((pole, index) => {
      const members = (grouped.get(pole) ?? []).slice().sort((a, b) => a.id.localeCompare(b.id));
      const slot = SLOTS[index % SLOTS.length];
      const color = moduleColor(members);
      const stations = this.layoutModule(pole, color, members, slot);
      this.modules.push({ pole, color, count: members.length, stations });
      const label = labelSprite(pole, POLE_COLORS[color]);
      label.position.set(slot.x, 2.55, slot.z);
      this.labels.add(label);
    });

    this.placeCradle(agents);
    this.previousCounts = new Map(poles.map((pole) => [pole, grouped.get(pole)?.length ?? 0]));
    this.planks.count = this.plankCount;
    this.posts.count = this.postCount;
    this.planks.instanceMatrix.needsUpdate = true;
    this.posts.instanceMatrix.needsUpdate = true;
    if (this.planks.instanceColor) this.planks.instanceColor.needsUpdate = true;
    if (this.posts.instanceColor) this.posts.instanceColor.needsUpdate = true;
    this.applyGrow(this.growing ? 0.15 : 1);
    this.publishStats();
  }

  stationOf(agentId: string): [number, number, number] | null {
    return this.stations.get(agentId) ?? null;
  }

  cradlePosition(): [number, number, number] {
    return this.cradleAnchor;
  }

  hasCradlePlatform(): boolean {
    return this.hasCradle;
  }

  pulseCradle(): void {
    this.cradlePulse = 1;
  }

  stats(): RaftStats {
    const posts: Record<string, number> = {};
    for (const module of this.modules) posts[module.pole] = module.count;
    return { modules: this.modules.length, cradle: this.hasCradle, posts };
  }

  animate(time: number): void {
    if (this.growing) {
      const t = Math.min(1, (performance.now() - this.growStarted) / GROW_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      this.applyGrow(0.15 + eased * 0.85);
      if (t >= 1) this.growing = false;
    }
    if (this.cradlePulse > 0) {
      this.cradlePulse = Math.max(0, this.cradlePulse - 0.02);
      const scale = 1 + this.cradlePulse * 0.55;
      this.cradleRing.scale.set(scale, scale, scale);
      const material = this.cradleRing.material as THREE.MeshBasicMaterial;
      material.opacity = 0.35 + this.cradlePulse * 0.6;
    } else if (this.hasCradle) {
      this.cradleRing.position.y = 0.16 + Math.sin(time * 2.2) * 0.03;
    }
  }

  dispose(): void {
    this.planks.geometry.dispose();
    (this.planks.material as THREE.Material).dispose();
    this.posts.geometry.dispose();
    (this.posts.material as THREE.Material).dispose();
    this.cradle.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const material = child.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material.dispose();
      }
    });
    this.clearLabels();
  }

  private layoutModule(
    pole: string,
    color: PoleColor,
    members: BotAgent[],
    slot: { x: number; z: number }
  ): Station[] {
    const count = members.length;
    const cols = count <= 1 ? 1 : count <= 4 ? 2 : 3;
    const rows = Math.ceil(count / cols);
    const width = cols * CELL;
    const depth = rows * CELL;
    const hex = new THREE.Color(POLE_COLORS[color]);
    const stations: Station[] = [];

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = slot.x - width / 2 + CELL / 2 + col * CELL;
        const z = slot.z - depth / 2 + CELL / 2 + row * CELL;
        this.addPlank(x, DECK_Y, z, 0, hex);
        this.addPlank(x, DECK_Y, z + 0.28, 0, hex);
        this.addPlank(x, DECK_Y - 0.02, z - 0.28, 0, hex);
      }
    }

    const towardCenter = slot.x === 0 ? 0 : Math.sign(-slot.x);
    const bridgeX = slot.x + towardCenter * (width / 2 + 0.55);
    const bridgeZ = slot.z;
    this.addPlank(bridgeX, DECK_Y, bridgeZ, towardCenter === 0 ? Math.PI / 2 : 0, hex);
    this.addPlank(slot.x + towardCenter * (width / 2 + 1.15), DECK_Y, bridgeZ, towardCenter === 0 ? Math.PI / 2 : 0, hex);

    members.forEach((agent, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const x = slot.x - width / 2 + CELL / 2 + col * CELL;
      const z = slot.z - depth / 2 + CELL / 2 + row * CELL;
      this.addPost(x + 0.32, DECK_Y + 0.22, z - 0.28, hex);
      const position: [number, number, number] = [x, STAND_Y, z];
      this.stations.set(agent.id, position);
      stations.push({ agentId: agent.id, position });
    });

    void pole;
    return stations;
  }

  private placeCradle(agents: BotAgent[]): void {
    const owner = agents.find((agent) => agent.cradle === true && agent.status !== 'archived');
    this.cradle.traverse((child) => {
      if (child instanceof THREE.Mesh && child !== this.cradleRing) {
        child.geometry.dispose();
        const material = child.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material.dispose();
      }
    });
    this.cradle.clear();
    this.hasCradle = Boolean(owner);
    this.cradle.visible = this.hasCradle;
    if (!owner) return;

    const station = this.stations.get(owner.id);
    const x = station ? station[0] + (station[0] >= 0 ? -1.35 : 1.35) : 0;
    const z = station ? station[2] + 1.15 : 8.8;
    this.cradleAnchor = [x, STAND_Y, z];

    const hex = poleHex(owner) || '#d7c4a0';
    const color = new THREE.Color(hex);
    for (let i = 0; i < 3; i++) {
      const plank = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.08, 0.32),
        new THREE.MeshStandardMaterial({ color, roughness: 0.8 })
      );
      plank.position.set(0, 0, -0.34 + i * 0.34);
      this.cradle.add(plank);
    }
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.04, 6, 18),
      new THREE.MeshStandardMaterial({ color: 0xf2d28a, roughness: 0.45 })
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.08;
    this.cradleRing.position.set(0, 0.16, 0);
    this.cradle.add(rim, this.cradleRing);
    this.cradle.position.set(x, DECK_Y, z);
  }

  private addPlank(x: number, y: number, z: number, rotationY: number, color: THREE.Color): void {
    if (this.plankCount >= MAX_PLANKS) return;
    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set(0, rotationY, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    this.planks.setMatrixAt(this.plankCount, this.dummy.matrix);
    this.planks.setColorAt(this.plankCount, color);
    this.plankCount++;
  }

  private addPost(x: number, y: number, z: number, color: THREE.Color): void {
    if (this.postCount >= MAX_POSTS) return;
    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    this.posts.setMatrixAt(this.postCount, this.dummy.matrix);
    this.posts.setColorAt(this.postCount, color);
    this.postCount++;
  }

  private applyGrow(scale: number): void {
    if (!this.growing && scale >= 1) return;
    for (let i = 0; i < this.plankCount; i++) {
      this.planks.getMatrixAt(i, this.dummy.matrix);
      this.dummy.matrix.decompose(this.dummy.position, this.dummy.quaternion, this.dummy.scale);
      this.dummy.scale.set(scale, scale, scale);
      this.dummy.updateMatrix();
      this.planks.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.postCount; i++) {
      this.posts.getMatrixAt(i, this.dummy.matrix);
      this.dummy.matrix.decompose(this.dummy.position, this.dummy.quaternion, this.dummy.scale);
      this.dummy.scale.set(scale, scale, scale);
      this.dummy.updateMatrix();
      this.posts.setMatrixAt(i, this.dummy.matrix);
    }
    this.planks.instanceMatrix.needsUpdate = true;
    this.posts.instanceMatrix.needsUpdate = true;
  }

  private clearLabels(): void {
    this.labels.traverse((child) => {
      if (child instanceof THREE.Sprite) {
        child.material.map?.dispose();
        child.material.dispose();
      }
    });
    this.labels.clear();
  }

  private publishStats(): void {
    const root = document.getElementById('app');
    if (!root) return;
    root.dataset.raft = JSON.stringify(this.stats());
  }
}
