import * as THREE from 'three';
import { ROOMS, orderBotsForDesks, roomForPole, type RoomConfig } from '@/walk/rooms';
import type { FlotteBot, FlotteStatus } from '@/flotte/etat';

interface Desk {
  botId: string | null;
  roomId: string;
  group: THREE.Group;
  screen: THREE.Mesh;
  lamp: THREE.Mesh;
  plate: THREE.Sprite;
}

function box(w: number, h: number, d: number, color: number, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color })
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

function sign(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#10151f';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = color;
    ctx.font = '600 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(2.4, 0.6, 1);
  return sprite;
}

function plateSprite(): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(1.15, 0.29, 1);
  sprite.visible = false;
  sprite.userData.canvas = canvas;
  return sprite;
}

function paintPlate(sprite: THREE.Sprite, title: string, task: string): void {
  const canvas = sprite.userData.canvas as HTMLCanvasElement;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(8, 12, 20, 0.82)';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#f4f1ea';
  ctx.font = '600 36px sans-serif';
  ctx.fillText(title.slice(0, 22), 18, 48);
  ctx.fillStyle = '#f5d76e';
  ctx.font = '28px sans-serif';
  ctx.fillText((task || 'Sans tâche').slice(0, 28), 18, 96);
  const texture = sprite.material.map;
  if (texture) texture.needsUpdate = true;
}

const ROOM_COLOR: Record<string, number> = {
  hold: 0x8a7358,
  machines: 0x7d8b9c,
  creation: 0x8d7eae,
  admin: 0x7e9486,
  vision: 0x6f93a6,
  sante: 0xa48484,
  generic: 0x848c98,
};

export class OfficeRooms {
  readonly group = new THREE.Group();
  private readonly rooms = new Map<string, THREE.Group>();
  private readonly desks: Desk[] = [];

  constructor() {
    this.group.name = 'OfficeRooms';
    const fill = new THREE.HemisphereLight(0xf2efe6, 0x2a241c, 1.15);
    fill.position.set(0, 6, -15);
    this.group.add(fill);
    for (const room of ROOMS) {
      if (room.id === 'command' || room.id === 'main') continue;
      const built = this.buildRoom(room);
      this.rooms.set(room.id, built);
      this.group.add(built);
    }
  }

  deskFor(botId: string): Desk | undefined {
    return this.desks.find((desk) => desk.botId === botId);
  }

  postOf(bot: FlotteBot, indexInRoom: number): { x: number; z: number } | null {
    const roomId = roomForPole(bot.pole);
    const room = ROOMS.find((entry) => entry.id === roomId);
    if (!room || indexInRoom >= room.desks.length) return null;
    return room.desks[indexInRoom];
  }

  applyFleet(bots: FlotteBot[]): void {
    for (const desk of this.desks) desk.botId = null;
    const used = new Map<string, number>();
    for (const bot of orderBotsForDesks(bots)) {
      const roomId = roomForPole(bot.pole);
      const index = used.get(roomId) ?? 0;
      used.set(roomId, index + 1);
      const roomDesks = this.desks.filter((desk) => desk.roomId === roomId);
      const desk = roomDesks[index];
      if (!desk) continue;
      desk.botId = bot.id;
      this.paintDesk(desk, bot.status, bot.name, bot.task ?? '');
    }
    for (const desk of this.desks) {
      if (!desk.botId) this.paintDesk(desk, 'idle', '', '');
    }
  }

  update(time: number, camera: THREE.Vector3, viewRadius = 28): void {
    for (const [id, group] of this.rooms) {
      const room = ROOMS.find((entry) => entry.id === id);
      if (!room) continue;
      const dx = camera.x - room.transform.x;
      const dz = camera.z - room.transform.z;
      group.visible = Math.hypot(dx, dz) < viewRadius;
    }
    let nearest: Desk | null = null;
    let nearestDist = 3;
    for (const desk of this.desks) {
      const pulse = desk.group.userData.pulse as FlotteStatus | undefined;
      if (pulse === 'blocked' || pulse === 'waiting_owner') {
        const wave = 0.45 + Math.abs(Math.sin(time * 4)) * 0.55;
        const material = desk.lamp.material as THREE.MeshLambertMaterial;
        material.emissiveIntensity = wave;
        const screen = desk.screen.material as THREE.MeshBasicMaterial;
        screen.color.setHex(pulse === 'blocked' ? 0xef4444 : 0xf59e0b);
        screen.color.multiplyScalar(0.45 + wave * 0.55);
      }
      if (!desk.botId) {
        desk.plate.visible = false;
        continue;
      }
      const dx = camera.x - desk.group.position.x;
      const dz = camera.z - desk.group.position.z;
      const dist = Math.hypot(dx, dz);
      desk.plate.visible = false;
      if (dist <= 3 && dist < nearestDist) {
        nearestDist = dist;
        nearest = desk;
      }
    }
    if (nearest) nearest.plate.visible = true;
  }

  private buildRoom(room: RoomConfig): THREE.Group {
    const group = new THREE.Group();
    group.name = `Room_${room.id}`;
    const color = ROOM_COLOR[room.id] ?? 0x333842;
    const width = room.floor.maxX - room.floor.minX;
    const depth = room.floor.maxZ - room.floor.minZ;
    const { x, z } = room.transform;
    group.add(box(width, 0.08, depth, 0xc4b49a, x, 0.5, z));
    const wallH = 2.4;
    const thick = 0.12;
    this.addWalls(group, room, color, wallH, thick);
    const lamp = new THREE.PointLight(0xfff1d6, room.id === 'hold' ? 5.2 : 2.8, 16, 1.2);
    lamp.position.set(x, 2.15, z);
    group.add(lamp);
    group.add(box(width, 0.08, depth, 0x6d5c48, x, 2.92, z));
    const label = sign(room.label, '#f5d76e');
    const signZ = room.id === 'hold' ? room.floor.minZ + 0.2 : z;
    const signX = room.id === 'hold' ? x : (x < 0 ? room.floor.minX + 0.2 : room.floor.maxX - 0.2);
    label.position.set(signX, 2.55, signZ);
    group.add(label);
    this.addDoorFrame(group, room);

    room.desks.forEach((desk, index) => {
      const station = new THREE.Group();
      station.position.set(desk.x, 0.54, desk.z);
      if (room.id !== 'hold') station.rotation.y = room.transform.x < 0 ? -Math.PI / 2 : Math.PI / 2;
      station.add(box(1.05, 0.08, 0.62, 0x6b4a2b, 0, 0.72, 0));
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.42, 0.06),
        new THREE.MeshBasicMaterial({ color: 0x141820 })
      );
      // Beside the bot and low enough that the face stays visible from the door.
      screen.position.set(0.42, 0.8, -0.18);
      screen.scale.set(0.72, 0.52, 1);
      const lamp = box(0.12, 0.18, 0.12, 0x222222, 0.46, 0.86, 0.1);
      station.add(screen, lamp);
      const plate = plateSprite();
      plate.position.set(0, 1.72, 0);
      station.add(plate);
      group.add(station);
      this.desks.push({ botId: null, roomId: room.id, group: station, screen, lamp, plate });
      void index;
    });
    return group;
  }

  private addDoorFrame(group: THREE.Group, room: RoomConfig): void {
    const frame = new THREE.Group();
    frame.name = `Door_${room.id}`;
    const wood = 0x3a2a1c;
    if (room.id === 'hold') {
      const z = room.floor.maxZ;
      frame.add(box(0.1, 2.05, 0.1, wood, room.transform.x - 0.62, 1.52, z));
      frame.add(box(0.1, 2.05, 0.1, wood, room.transform.x + 0.62, 1.52, z));
      frame.add(box(1.34, 0.1, 0.1, wood, room.transform.x, 2.52, z));
    } else {
      const x = room.transform.x < 0 ? room.floor.maxX : room.floor.minX;
      const z = room.transform.z;
      frame.add(box(0.1, 2.05, 0.1, wood, x, 1.52, z - 0.62));
      frame.add(box(0.1, 2.05, 0.1, wood, x, 1.52, z + 0.62));
      frame.add(box(0.1, 0.1, 1.34, wood, x, 2.52, z));
    }
    group.add(frame);
  }

  private addWalls(group: THREE.Group, room: RoomConfig, color: number, wallH: number, thick: number): void {
    const { x, z } = room.transform;
    const width = room.floor.maxX - room.floor.minX;
    const depth = room.floor.maxZ - room.floor.minZ;
    if (room.id === 'hold') {
      group.add(box(width, wallH, thick, color, x, 1.7, room.floor.minZ));
      group.add(box((width - 1.6) / 2, wallH, thick, color, x - width / 4 - 0.4, 1.7, room.floor.maxZ));
      group.add(box((width - 1.6) / 2, wallH, thick, color, x + width / 4 + 0.4, 1.7, room.floor.maxZ));
      for (const side of [-1, 1]) {
        const wallX = side < 0 ? room.floor.minX : room.floor.maxX;
        const gaps = ROOMS
          .filter((entry) => entry.id !== 'hold' && entry.id !== 'command' && entry.id !== 'main' && Math.sign(entry.transform.x) === side)
          .map((entry) => entry.transform.z)
          .sort((a, b) => a - b);
        let cursor = room.floor.minZ;
        for (const gap of gaps) {
          const end = gap - 0.75;
          if (end > cursor) group.add(box(thick, wallH, end - cursor, color, wallX, 1.7, (cursor + end) / 2));
          cursor = gap + 0.75;
        }
        if (room.floor.maxZ > cursor) {
          group.add(box(thick, wallH, room.floor.maxZ - cursor, color, wallX, 1.7, (cursor + room.floor.maxZ) / 2));
        }
      }
      return;
    }
    group.add(box(width, wallH, thick, color, x, 1.7, room.floor.minZ));
    group.add(box(width, wallH, thick, color, x, 1.7, room.floor.maxZ));
    const outerX = x < 0 ? room.floor.minX : room.floor.maxX;
    const innerX = x < 0 ? room.floor.maxX : room.floor.minX;
    group.add(box(thick, wallH, depth, color, outerX, 1.7, z));
    group.add(box(thick, wallH, (depth - 1.4) / 2, color, innerX, 1.7, z - depth / 4 - 0.35));
    group.add(box(thick, wallH, (depth - 1.4) / 2, color, innerX, 1.7, z + depth / 4 + 0.35));
  }

  private paintDesk(desk: Desk, status: FlotteStatus, name: string, task: string): void {
    const screen = desk.screen.material as THREE.MeshBasicMaterial;
    const lamp = desk.lamp.material as THREE.MeshLambertMaterial;
    desk.group.userData.pulse = status;
    if (status === 'working') {
      screen.color = new THREE.Color(0x8dffb0);
      lamp.emissive = new THREE.Color(0xffe2a8);
      lamp.emissiveIntensity = 1;
    } else if (status === 'blocked') {
      screen.color = new THREE.Color(0xef4444);
      lamp.emissive = new THREE.Color(0xef4444);
      lamp.emissiveIntensity = 0.8;
    } else if (status === 'waiting_owner') {
      screen.color = new THREE.Color(0xf59e0b);
      lamp.emissive = new THREE.Color(0xf59e0b);
      lamp.emissiveIntensity = 0.8;
    } else {
      screen.color = new THREE.Color(0x141820);
      lamp.emissive = new THREE.Color(0x000000);
      lamp.emissiveIntensity = 0;
    }
    if (name) paintPlate(desk.plate, name, task);
  }
}
