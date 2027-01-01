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

/** Placeholder rooms. Swap `glb` later; the transform stays the anchor. */
export const ROOMS: RoomConfig[] = [
  {
    ...room('command', 'Pont de commandement', 0, 15.4, 6.4, 3.3, Math.PI, []),
    spawn: { x: 3.4, z: 13.3, yaw: Math.PI },
  },
  {
    ...room('main', 'Pont principal', 0, 1.0, 4.3, 10.6, 0, []),
    spawn: { x: 0, z: -6.4, yaw: 0 },
  },
  {
    ...room('hold', 'La cale', 0, -15.6, 4.2, 4.6, 0, []),
    spawn: { x: 0, z: -11.6, yaw: 0 },
  },
  {
    ...room('machines', 'Machines', -8.1, -18.6, 2.5, 1.7, Math.PI / 2, [
      { x: -7.3, z: -19.5 },
      { x: -7.3, z: -18.6 },
      { x: -7.3, z: -17.7 },
      { x: -9.2, z: -19.5 },
      { x: -9.2, z: -18.6 },
      { x: -9.2, z: -17.7 },
    ]),
    spawn: { x: -4.9, z: -18.6, yaw: Math.PI / 2 },
  },
  {
    ...room('creation', 'Création', -8.1, -15.2, 2.5, 1.7, Math.PI / 2, [
      { x: -7.3, z: -16.1 },
      { x: -7.3, z: -15.2 },
      { x: -7.3, z: -14.3 },
      { x: -9.2, z: -16.1 },
      { x: -9.2, z: -15.2 },
      { x: -9.2, z: -14.3 },
    ]),
    spawn: { x: -4.9, z: -15.2, yaw: Math.PI / 2 },
  },
  {
    ...room('admin', 'Administration', -8.1, -11.8, 2.5, 1.7, Math.PI / 2, [
      { x: -7.3, z: -12.7 },
      { x: -7.3, z: -11.8 },
      { x: -7.3, z: -10.9 },
      { x: -9.2, z: -12.7 },
      { x: -9.2, z: -11.8 },
      { x: -9.2, z: -10.9 },
    ]),
    spawn: { x: -4.9, z: -11.8, yaw: Math.PI / 2 },
  },
  {
    ...room('vision', 'Vision / CEO', 8.1, -18.6, 2.5, 1.7, -Math.PI / 2, [
      { x: 7.3, z: -19.5 },
      { x: 7.3, z: -18.6 },
      { x: 7.3, z: -17.7 },
      { x: 9.2, z: -19.5 },
      { x: 9.2, z: -18.6 },
      { x: 9.2, z: -17.7 },
    ]),
    spawn: { x: 4.9, z: -18.6, yaw: -Math.PI / 2 },
  },
  {
    ...room('sante', 'Santé', 8.1, -15.2, 2.5, 1.7, -Math.PI / 2, [
      { x: 7.3, z: -16.1 },
      { x: 7.3, z: -15.2 },
      { x: 7.3, z: -14.3 },
      { x: 9.2, z: -16.1 },
      { x: 9.2, z: -15.2 },
      { x: 9.2, z: -14.3 },
    ]),
    spawn: { x: 4.9, z: -15.2, yaw: -Math.PI / 2 },
  },
  {
    ...room('generic', 'Salle commune', 8.1, -11.8, 2.5, 1.7, -Math.PI / 2, [
      { x: 7.3, z: -12.7 },
      { x: 7.3, z: -11.8 },
      { x: 7.3, z: -10.9 },
      { x: 9.2, z: -12.7 },
      { x: 9.2, z: -11.8 },
      { x: 9.2, z: -10.9 },
    ]),
    spawn: { x: 4.9, z: -11.8, yaw: -Math.PI / 2 },
  },
];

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
    { minX: -1.3, maxX: 1.3, minZ: -11.3, maxZ: -8.8 },
    { minX: 2.4, maxX: 5.2, minZ: 9.4, maxZ: 13.2 },
    { minX: -5.6, maxX: -4.0, minZ: -19.4, maxZ: -17.8 },
    { minX: -5.6, maxX: -4.0, minZ: -16.0, maxZ: -14.4 },
    { minX: -5.6, maxX: -4.0, minZ: -12.6, maxZ: -11.0 },
    { minX: 4.0, maxX: 5.6, minZ: -19.4, maxZ: -17.8 },
    { minX: 4.0, maxX: 5.6, minZ: -16.0, maxZ: -14.4 },
    { minX: 4.0, maxX: 5.6, minZ: -12.6, maxZ: -11.0 },
  ];
}

export function walkableFloors(): Aabb[] {
  return [...ROOMS.map((entry) => entry.floor), ...walkCorridors()];
}

export function insideAny(x: number, z: number, floors: Aabb[], pad = 0): boolean {
  return floors.some((floor) => x >= floor.minX - pad && x <= floor.maxX + pad && z >= floor.minZ - pad && z <= floor.maxZ + pad);
}

/** Outer walls. Door gaps are left open so the route stays walkable. */
export function officeColliders(): Aabb[] {
  return [
    { minX: -6.7, maxX: 2.7, minZ: 11.7, maxZ: 12.05 },
    { minX: 5.1, maxX: 6.7, minZ: 11.7, maxZ: 12.05 },
    { minX: -6.7, maxX: 6.7, minZ: 18.7, maxZ: 19.05 },
    { minX: -6.85, maxX: -6.5, minZ: 11.8, maxZ: 19.0 },
    { minX: 6.5, maxX: 6.85, minZ: 11.8, maxZ: 19.0 },
    { minX: -4.4, maxX: -1.35, minZ: -20.4, maxZ: -20.05 },
    { minX: 1.35, maxX: 4.4, minZ: -20.4, maxZ: -20.05 },
    { minX: -4.4, maxX: -1.35, minZ: -11.15, maxZ: -10.85 },
    { minX: 1.35, maxX: 4.4, minZ: -11.15, maxZ: -10.85 },
    { minX: -4.45, maxX: -4.15, minZ: -20.3, maxZ: -19.5 },
    { minX: -4.45, maxX: -4.15, minZ: -17.7, maxZ: -16.1 },
    { minX: -4.45, maxX: -4.15, minZ: -14.3, maxZ: -12.7 },
    { minX: -4.45, maxX: -4.15, minZ: -10.9, maxZ: -10.9 },
    { minX: 4.15, maxX: 4.45, minZ: -20.3, maxZ: -19.5 },
    { minX: 4.15, maxX: 4.45, minZ: -17.7, maxZ: -16.1 },
    { minX: 4.15, maxX: 4.45, minZ: -14.3, maxZ: -12.7 },
    { minX: -10.7, maxX: -5.5, minZ: -20.45, maxZ: -20.15 },
    { minX: -10.7, maxX: -5.5, minZ: -10.15, maxZ: -9.85 },
    { minX: -10.75, maxX: -10.45, minZ: -20.4, maxZ: -10.0 },
    { minX: -5.7, maxX: -5.4, minZ: -20.3, maxZ: -19.5 },
    { minX: -5.7, maxX: -5.4, minZ: -17.7, maxZ: -16.1 },
    { minX: -5.7, maxX: -5.4, minZ: -14.3, maxZ: -12.7 },
    { minX: -5.7, maxX: -5.4, minZ: -10.9, maxZ: -10.1 },
    { minX: 5.5, maxX: 10.7, minZ: -20.45, maxZ: -20.15 },
    { minX: 5.5, maxX: 10.7, minZ: -10.15, maxZ: -9.85 },
    { minX: 10.45, maxX: 10.75, minZ: -20.4, maxZ: -10.0 },
    { minX: 5.4, maxX: 5.7, minZ: -20.3, maxZ: -19.5 },
    { minX: 5.4, maxX: 5.7, minZ: -17.7, maxZ: -16.1 },
    { minX: 5.4, maxX: 5.7, minZ: -14.3, maxZ: -12.7 },
    { minX: 5.4, maxX: 5.7, minZ: -10.9, maxZ: -10.1 },
  ];
}
