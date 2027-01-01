import * as THREE from 'three';
import type { BotAgent, CrewMember } from '@/types';
import { poleHex } from '@/types';
import { RaftModules } from './RaftModules';
import { sternPlatformSize } from '@/command/placement';

export type ShipRoom = 'vision' | 'bureau' | 'pont';

const WOOD = 0x3a2718;
const WOOD_DARK = 0x24160e;
const HULL = 0x1a120c;
const RAIL = 0x5a3b22;
const SEA = 0x071018;
const CYAN = 0x3ec6d8;
const AMBER = 0xc9842a;

function mat(color: number, roughness = 0.82): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04 });
}

function box(
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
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
  ctx.font = 'bold 36px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 50, 470);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false })
  );
  sprite.scale.set(3.4, 0.64, 1);
  return sprite;
}

function cardSprite(title: string, body: string, accent = '#c9842a'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(18, 12, 8, 0.92)';
  ctx.beginPath();
  ctx.roundRect(6, 6, 500, 180, 14);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.font = 'bold 28px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(title.slice(0, 28), 24, 46, 460);
  ctx.fillStyle = '#d5c4a4';
  ctx.font = '24px Inter, sans-serif';
  const line = body.replace(/\s+/g, ' ').trim() || 'Aucune carte';
  ctx.fillText(line.slice(0, 42), 24, 96, 460);
  if (line.length > 42) ctx.fillText(line.slice(42, 84), 24, 132, 460);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false })
  );
  sprite.scale.set(2.2, 0.82, 1);
  return sprite;
}

export class ShipDeck {
  readonly group = new THREE.Group();
  private cards = new THREE.Group();
  private interiors = new THREE.Group();
  private holo: THREE.Mesh[] = [];
  private labels: THREE.Sprite[] = [];
  private raft = new RaftModules();

  constructor() {
    this.group.name = 'ShipDeck';
    this.cards.name = 'BureauCards';
    this.build();
    this.interiors.name = 'BoatInteriors';
    this.group.add(this.interiors);
    this.interiors.add(this.cards);
    this.group.add(this.raft.group);
  }

  private build(): void {
    const sea = new THREE.Mesh(
      new THREE.CircleGeometry(48, 32),
      new THREE.MeshStandardMaterial({ color: SEA, roughness: 0.95, metalness: 0.05 })
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.55;
    this.group.add(sea);

    this.group.add(box(9.2, 1.1, 22, HULL, 0, -0.15, 0.6));
    this.group.add(box(8.4, 0.16, 20.2, WOOD, 0, 0.46, 0.5));
    const stern = sternPlatformSize();
    const sternDeck = box(stern.width, stern.height, stern.depth, WOOD, stern.x, stern.y, stern.z);
    sternDeck.name = 'SternPlatform';
    this.group.add(sternDeck);

    const bow = new THREE.Mesh(new THREE.ConeGeometry(3.5, 3.2, 4), mat(HULL, 0.78));
    bow.name = 'BowCone';
    bow.rotation.x = Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.position.set(0, -0.05, -10.2);
    this.group.add(bow);

    this.group.add(box(16.8, 0.7, 0.18, RAIL, 0, 0.95, 21.05));
    this.group.add(box(0.18, 0.7, 19.6, RAIL, -4.3, 0.95, 0.5));
    this.group.add(box(0.18, 0.7, 19.6, RAIL, 4.3, 0.95, 0.5));
    this.group.add(box(2.2, 0.1, 2.4, WOOD_DARK, 3.1, 0.58, 8.6));

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7.2, 8), mat(WOOD_DARK));
    mast.position.set(0, 4.1, 1.2);
    this.group.add(mast);

    const sail = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 4.2),
      new THREE.MeshStandardMaterial({
        color: 0x2a2118,
        roughness: 0.9,
        side: THREE.DoubleSide,
      })
    );
    sail.position.set(0.1, 4.4, 1.2);
    this.group.add(sail);

    this.interiors.add(box(5.2, 0.08, 4.2, 0x102028, 0, 0.58, -5.6));
    const visionRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.7, 0.035, 6, 28),
      new THREE.MeshBasicMaterial({ color: CYAN })
    );
    visionRing.rotation.x = Math.PI / 2;
    visionRing.position.set(0, 0.68, -5.6);
    this.interiors.add(visionRing);

    for (let i = 0; i < 3; i++) {
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(1.3, 0.8),
        new THREE.MeshBasicMaterial({
          color: CYAN,
          transparent: true,
          opacity: 0.18,
          side: THREE.DoubleSide,
        })
      );
      const angle = (i / 3) * Math.PI * 2;
      panel.position.set(Math.cos(angle) * 2.1, 1.7, -5.6 + Math.sin(angle) * 1.4);
      panel.lookAt(0, 1.7, -5.6);
      this.interiors.add(panel);
      this.holo.push(panel);
    }

    this.interiors.add(box(3.4, 1.5, 2.6, WOOD_DARK, -1.5, 1.3, 0.4));
    this.interiors.add(box(2.2, 0.12, 1.1, 0x4a301c, -1.5, 0.95, 1.7));
    this.interiors.add(box(7.2, 0.06, 7.2, 0x2c2116, -0.2, 0.56, 5.6));

    const visionLabel = labelSprite('Salle de vision', '#7ee7f2');
    visionLabel.position.set(0, 3.1, -5.6);
    this.interiors.add(visionLabel);

    const bureauLabel = labelSprite('Bureau', '#e7c27a');
    bureauLabel.position.set(-1.5, 2.7, 0.4);
    this.interiors.add(bureauLabel);

    const pontLabel = labelSprite('Pont', '#d7c4a0');
    pontLabel.position.set(0.2, 2.5, 4.8);
    this.interiors.add(pontLabel);
    this.labels.push(visionLabel, bureauLabel, pontLabel);

    const lamp = new THREE.PointLight(AMBER, 1.1, 16, 2);
    lamp.position.set(0, 3.2, 1);
    this.interiors.add(lamp);

    const holoLight = new THREE.PointLight(CYAN, 0.8, 10, 2);
    holoLight.position.set(0, 2.2, -5.6);
    this.interiors.add(holoLight);
  }

  animate(time: number): void {
    this.holo.forEach((panel, index) => {
      const material = panel.material as THREE.MeshBasicMaterial;
      material.opacity = 0.12 + Math.sin(time * 1.4 + index) * 0.06;
      panel.position.y = 1.7 + Math.sin(time * 0.8 + index) * 0.06;
    });
    this.raft.animate(time);
  }

  syncFleet(agents: BotAgent[]): void {
    this.raft.sync(agents);
  }

  cradlePosition(): [number, number, number] {
    return this.raft.cradlePosition();
  }

  pulseCradle(): void {
    this.raft.pulseCradle();
  }

  roomOf(agent: BotAgent): ShipRoom | 'archived' {
    if (agent.status === 'archived') return 'archived';
    if (this.knownRoom(agent.room)) return agent.room;
    return 'pont';
  }

  private knownRoom(room: string | undefined): room is ShipRoom {
    return room === 'vision' || room === 'bureau' || room === 'pont';
  }

  agentPosition(agent: BotAgent, indexInRoom: number): [number, number, number] {
    const room = this.roomOf(agent);
    if (room === 'archived') {
      return [3.1, 0.66, 8.1 + indexInRoom * 1.05];
    }
    const station = this.raft.stationOf(agent.id);
    if (station) return station;
    if (room === 'vision') {
      const col = indexInRoom % 3;
      const row = Math.floor(indexInRoom / 3);
      return [-1.7 + col * 1.7, 0.62, -6.6 + row * 1.45];
    }
    if (room === 'bureau') {
      const col = indexInRoom % 2;
      const row = Math.floor(indexInRoom / 2);
      return [-2.4 + col * 1.7, 0.54, 1.7 + row * 1.35];
    }
    const col = indexInRoom % 4;
    const row = Math.floor(indexInRoom / 4);
    return [-3.15 + col * 1.7, 0.54, 3.2 + row * 1.5];
  }

  crewPosition(_member: CrewMember, index: number): [number, number, number] {
    return [3.15, 0.54, 3.4 + index * 1.35];
  }

  updateCards(agents: BotAgent[]): void {
    this.cards.traverse((child) => {
      if (child instanceof THREE.Sprite) {
        child.material.map?.dispose();
        child.material.dispose();
      }
    });
    this.cards.clear();

    const bureau = agents.filter((agent) => agent.status !== 'archived' && agent.room === 'bureau');
    bureau.slice(0, 4).forEach((agent, index) => {
      const task = agent.currentTask || agent.lastThought || agent.activity || '';
      const card = cardSprite(agent.label, task, poleHex(agent) || '#c9842a');
      card.position.set(-1.5, 2.15 + index * 0.15, 2.5 + index * 0.35);
      this.cards.add(card);
    });
  }

  setPoleLabelsVisible(visible: boolean): void {
    this.raft.setLabelsVisible(visible);
  }

  setBoatInteriorVisible(visible: boolean): void {
    this.interiors.visible = visible;
    this.raft.group.visible = visible;
  }

  setWalkLabels(visible: boolean): void {
    this.labels.forEach((label) => {
      label.visible = visible;
    });
    const bow = this.group.getObjectByName('BowCone');
    if (bow) bow.visible = visible;
  }

  walkColliders(): Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> {
    return [
      { minX: -4.55, maxX: -4.02, minZ: -9.5, maxZ: 10.5 },
      { minX: 4.02, maxX: 4.55, minZ: -9.5, maxZ: 10.5 },
      { minX: -8.4, maxX: 8.4, minZ: 20.85, maxZ: 21.25 },
      { minX: -3.4, maxX: -1.35, minZ: -10.6, maxZ: -9.45 },
      { minX: 1.35, maxX: 3.4, minZ: -10.6, maxZ: -9.45 },
      { minX: -0.3, maxX: 0.3, minZ: 0.9, maxZ: 1.5 },
      { minX: -3.3, maxX: 0.3, minZ: -0.95, maxZ: 1.75 },
    ];
  }

  dispose(): void {
    this.raft.dispose();
    this.group.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const material = child.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material.dispose();
      }
      if (child instanceof THREE.Sprite) {
        child.material.map?.dispose();
        child.material.dispose();
      }
    });
  }
}
