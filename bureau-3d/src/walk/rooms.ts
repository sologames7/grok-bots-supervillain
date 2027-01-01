import type { Aabb } from './motion';

export interface RoomConfig {
  id: string;
  label: string;
  /** World transform used when a later GLB replaces the blockout. */
  transform: { x: number; y: number; z: number; rotationY: number };
  /** Empty until the architect GLB is dropped in. */
  glb: string | null;
  spawn: { x: number; z: number; yaw: number };
  floor: Aabb;
  desks: Array<{ x: number; z: number }>;
}

export const ROOM_ORDER = [
  'command',
  'main',
  'hold',
  'machines',
  'creation',
  'admin',
  'vision',
  'sante',
  'generic',
] as const;

export type RoomId = (typeof ROOM_ORDER)[number];

const FLOOR_Y = 0.54;

function room(
  id: RoomId,
  label: string,
  x: number,
  z: number,
  halfW: number,
  halfD: number,
  yaw: number,
  desks: Array<{ x: number; z: number }>
): RoomConfig {
  return {
    id,
    label,
    transform: { x, y: FLOOR_Y, z, rotationY: 0 },
    glb: null,
    spawn: { x, z, yaw },
    floor: { minX: x - halfW, maxX: x + halfW, minZ: z - halfD, maxZ: z + halfD },
    desks,
  };
}

function poleDesks(side: -1 | 1, z: number): Array<{ x: number; z: number }> {
  const near = side * 10.1;
  const far = side * 12.3;
  return [
    { x: near, z: z - 0.7 },
    { x: near, z },
    { x: near, z: z + 0.7 },
    { x: far, z: z - 0.7 },
    { x: far, z },
    { x: far, z: z + 0.7 },
  ];
}

/** Placeholder rooms. Swap `glb` later; the transform stays the anchor. */
export const ROOMS: RoomConfig[] = [
  {
    ...room('command', 'Pont de commandement', 0, 15.4, 6.4, 3.3, 0, []),
    spawn: { x: 3.15, z: 13.4, yaw: Math.PI },
  },
  {
    ...room('main', 'Pont principal', 0, 1.0, 4.3, 10.6, 0, []),
    spawn: { x: 1.8, z: 5.2, yaw: 0 },
  },
  {
    ...room('hold', 'La cale', 0, -16.0, 4.4, 5.2, 0, []),
    spawn: { x: 0, z: -11.6, yaw: 0 },
  },
  {
    ...room('machines', 'Machines', -10.2, -18.4, 3.8, 1.15, Math.PI / 2, poleDesks(-1, -18.4)),
    spawn: { x: -6.55, z: -18.4, yaw: Math.PI / 2 },
  },
  {
    ...room('creation', 'Création', -10.2, -16.0, 3.8, 1.15, Math.PI / 2, poleDesks(-1, -16.0)),
    spawn: { x: -6.55, z: -16.0, yaw: Math.PI / 2 },
  },
  {
    ...room('admin', 'Administration', -10.2, -13.6, 3.8, 1.15, Math.PI / 2, poleDesks(-1, -13.6)),
    spawn: { x: -6.55, z: -13.6, yaw: Math.PI / 2 },
  },
  {
    ...room('vision', 'Vision / CEO', 10.2, -18.4, 3.8, 1.15, -Math.PI / 2, poleDesks(1, -18.4)),
    spawn: { x: 6.55, z: -18.4, yaw: -Math.PI / 2 },
  },
  {
    ...room('sante', 'Santé', 10.2, -16.0, 3.8, 1.15, -Math.PI / 2, poleDesks(1, -16.0)),
    spawn: { x: 6.55, z: -16.0, yaw: -Math.PI / 2 },
  },
  {
    ...room('generic', 'Salle commune', 10.2, -13.6, 3.8, 1.15, -Math.PI / 2, poleDesks(1, -13.6)),
    spawn: { x: 6.55, z: -13.6, yaw: -Math.PI / 2 },
  },
];

/** True when the spawn stands on the door side of every desk and looks toward them. */
export function spawnFacesDesks(room: RoomConfig): boolean {
  if (room.desks.length === 0) return true;
  const lookX = -Math.sin(room.spawn.yaw);
  const nearest = room.desks.reduce((best, desk) => (
    Math.abs(desk.x - room.spawn.x) < Math.abs(best.x - room.spawn.x) ? desk : best
  ));
  const towardDesks = Math.sign(nearest.x - room.spawn.x) || 1;
  const onVisitorSide = room.desks.every((desk) => Math.sign(desk.x - room.spawn.x) === towardDesks);
  return onVisitorSide && Math.sign(lookX) === towardDesks;
}

export function roomById(id: string): RoomConfig | undefined {
  return ROOMS.find((entry) => entry.id === id);
}

export function nextRoomId(id: string, direction: number): RoomId {
  const index = ROOM_ORDER.indexOf(id as RoomId);
  const from = index < 0 ? 0 : index;
  const next = (from + direction + ROOM_ORDER.length) % ROOM_ORDER.length;
  return ROOM_ORDER[next];
}

/** Door-side desks get one working bot and one idle bot when both are in the room. */
export function orderBotsForDesks<T extends { pole: string; status: string }>(bots: T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const bot of bots) {
    const room = roomForPole(bot.pole);
    const list = groups.get(room) ?? [];
    list.push(bot);
    groups.set(room, list);
  }
  const ordered: T[] = [];
  for (const list of groups.values()) {
    const working = list.filter((bot) => bot.status === 'working');
    const idle = list.filter((bot) => bot.status === 'idle');
    const rest = list.filter((bot) => bot.status !== 'working' && bot.status !== 'idle');
    const head: T[] = [];
    const firstWorking = working.shift();
    const firstIdle = idle.shift();
    if (firstWorking) head.push(firstWorking);
    if (firstIdle) head.push(firstIdle);
    ordered.push(...head, ...working, ...idle, ...rest);
  }
  return ordered;
}

/** Existing fleet poles land in a named room. Anything else uses the common room. */
export function roomForPole(pole: string | null | undefined): RoomId {
  const value = (pole ?? '').trim().toLowerCase();
  if (value === 'machines') return 'machines';
  if (value === 'création' || value === 'creation' || value === 'atelier') return 'creation';
  if (value === 'administration' || value === 'relais') return 'admin';
  if (value === 'vision' || value === 'ceo' || value === 'vision/ceo' || value === 'veille') return 'vision';
  if (value === 'santé' || value === 'sante') return 'sante';
  return 'generic';
}

export function walkCorridors(): Aabb[] {
  return [
    { minX: -1.7, maxX: 1.7, minZ: -11.4, maxZ: -9.2 },
    { minX: 2.5, maxX: 5.1, minZ: 9.6, maxZ: 13.5 },
    { minX: -6.6, maxX: -4.2, minZ: -19.15, maxZ: -17.65 },
    { minX: -6.6, maxX: -4.2, minZ: -16.75, maxZ: -15.25 },
    { minX: -6.6, maxX: -4.2, minZ: -14.35, maxZ: -12.85 },
    { minX: 4.2, maxX: 6.6, minZ: -19.15, maxZ: -17.65 },
    { minX: 4.2, maxX: 6.6, minZ: -16.75, maxZ: -15.25 },
    { minX: 4.2, maxX: 6.6, minZ: -14.35, maxZ: -12.85 },
  ];
}

/** Stern extension, side paths, and the arrival pad. Added only while lot 1 is on. */
export function lot1WalkFloors(): Aabb[] {
  return [
    { minX: -8.4, maxX: 8.4, minZ: 18.55, maxZ: 21.15 },
    { minX: -8.4, maxX: -6.45, minZ: 11.05, maxZ: 21.15 },
    { minX: 6.45, maxX: 8.4, minZ: 11.05, maxZ: 21.15 },
    { minX: -8.4, maxX: 8.4, minZ: 10.9, maxZ: 12.25 },
    { minX: 2.4, maxX: 4.4, minZ: 10.6, maxZ: 12.2 },
    { minX: -4.6, maxX: 4.6, minZ: 4.6, maxZ: 11.3 },
  ];
}

export function walkableFloors(lot1 = false): Aabb[] {
  const floors = [...ROOMS.map((entry) => entry.floor), ...walkCorridors()];
  return lot1 ? [...floors, ...lot1WalkFloors()] : floors;
}

export function insideAny(x: number, z: number, floors: Aabb[], pad = 0): boolean {
  return floors.some((floor) => x >= floor.minX - pad && x <= floor.maxX + pad && z >= floor.minZ - pad && z <= floor.maxZ + pad);
}

function wall(minX: number, maxX: number, minZ: number, maxZ: number): Aabb {
  return { minX, maxX, minZ, maxZ };
}

/** Outer walls. Door gaps are left open so the route stays walkable. */
export function officeColliders(): Aabb[] {
  const hold = roomById('hold')!;
  const poles = ROOMS.filter((entry) => entry.id !== 'command' && entry.id !== 'main' && entry.id !== 'hold');
  const boxes: Aabb[] = [
    wall(-6.7, 2.7, 11.7, 12.05),
    wall(5.1, 6.7, 11.7, 12.05),
    wall(-6.7, 6.7, 18.7, 19.05),
    wall(-6.85, -6.5, 11.8, 19.0),
    wall(6.5, 6.85, 11.8, 19.0),
    wall(hold.floor.minX, -1.7, hold.floor.maxZ - 0.16, hold.floor.maxZ + 0.16),
    wall(1.7, hold.floor.maxX, hold.floor.maxZ - 0.16, hold.floor.maxZ + 0.16),
    wall(hold.floor.minX, hold.floor.maxX, hold.floor.minZ - 0.16, hold.floor.minZ + 0.16),
  ];

  for (const side of [-1, 1] as const) {
    const wallX = side < 0 ? hold.floor.minX : hold.floor.maxX;
    const gaps = poles
      .filter((entry) => Math.sign(entry.transform.x) === side)
      .map((entry) => entry.transform.z)
      .sort((a, b) => a - b);
    let cursor = hold.floor.minZ;
    for (const gap of gaps) {
      boxes.push(wall(wallX - 0.16, wallX + 0.16, cursor, gap - 0.75));
      cursor = gap + 0.75;
    }
    boxes.push(wall(wallX - 0.16, wallX + 0.16, cursor, hold.floor.maxZ));
  }

  for (const entry of poles) {
    const left = entry.transform.x < 0;
    const outer = left ? entry.floor.minX : entry.floor.maxX;
    const inner = left ? entry.floor.maxX : entry.floor.minX;
    boxes.push(wall(entry.floor.minX, entry.floor.maxX, entry.floor.minZ - 0.16, entry.floor.minZ + 0.16));
    boxes.push(wall(entry.floor.minX, entry.floor.maxX, entry.floor.maxZ - 0.16, entry.floor.maxZ + 0.16));
    boxes.push(wall(outer - 0.16, outer + 0.16, entry.floor.minZ, entry.floor.maxZ));
    boxes.push(wall(inner - 0.16, inner + 0.16, entry.floor.minZ, entry.transform.z - 0.75));
    boxes.push(wall(inner - 0.16, inner + 0.16, entry.transform.z + 0.75, entry.floor.maxZ));
  }

  return boxes;
}
