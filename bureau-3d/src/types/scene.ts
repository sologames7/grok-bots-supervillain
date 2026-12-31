import type { Object3D, Vector3 } from 'three';

export interface SceneNode {
  name: string;
  object: Object3D;
  visible: boolean;
  category: 'wall' | 'structure' | 'station' | 'other';
}

export interface StationPosition {
  id: string;
  position: Vector3;
  found: boolean;
}

export interface CameraPreset {
  name: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    name: 'Overview',
    position: [13, 13, 15],
    target: [0, 0.5, 0],
  },
  {
    name: "God's-Eye",
    position: [0, 22, 0.1],
    target: [0, 0, 0],
  },
  {
    name: 'CEO Center',
    position: [3.2, 3.0, 4.0],
    target: [0, 0.8, 0],
  },
  {
    name: 'Reset',
    position: [13, 13, 15],
    target: [0, 0.5, 0],
  },
  {
    name: 'Commandement',
    position: [0.4, 4.1, 9.3],
    target: [1.6, 2.0, 17.0],
  },
];

export const FALLBACK_POSITIONS: Record<string, [number, number, number]> = {
  CEO_Center: [0, 1.0, 0],
  Bot_01: [-3.9, 1.0, -4.35],
  Bot_02: [-1.3, 1.0, -4.35],
  Bot_03: [1.3, 1.0, -4.35],
  Bot_04: [3.9, 1.0, -4.35],
  Bot_05: [-6.35, 1.0, -2.7],
  Bot_06: [-6.35, 1.0, -0.9],
  Bot_07: [-6.35, 1.0, 0.9],
  Bot_08: [-6.35, 1.0, 2.7],
  Bot_09: [-3.9, 1.0, 4.35],
  Bot_10: [-1.3, 1.0, 4.35],
  Bot_11: [1.3, 1.0, 4.35],
  Bot_12: [3.9, 1.0, 4.35],
  Bot_13: [6.35, 1.0, 2.7],
  Bot_14: [6.35, 1.0, 0.9],
  Bot_15: [6.35, 1.0, -0.9],
  Bot_16: [6.35, 1.0, -2.7],
};

export const ZONE_POSITIONS: Record<string, { base: [number, number, number]; direction: [number, number, number]; spacing: number }> = {
  Center: { base: [0, 1.0, 0], direction: [0, 0, 0], spacing: 0 },
  North: { base: [-5.2, 1.0, -4.35], direction: [2.6, 0, 0], spacing: 2.6 },
  East: { base: [-6.35, 1.0, -4.05], direction: [0, 0, 1.8], spacing: 1.8 },
  South: { base: [-5.2, 1.0, 4.35], direction: [2.6, 0, 0], spacing: 2.6 },
  West: { base: [6.35, 1.0, -4.05], direction: [0, 0, 1.8], spacing: 1.8 },
};

export function generateDynamicPosition(zone: string, indexInZone: number): [number, number, number] {
  const zoneConfig = ZONE_POSITIONS[zone];
  if (!zoneConfig) {
    const angle = indexInZone * 0.85;
    const radius = 3.2 + (indexInZone % 3) * 0.7;
    return [Math.cos(angle) * radius, 0, Math.sin(angle) * radius];
  }

  if (zone === 'Center') {
    return [0, 1.0, 0];
  }

  const [baseX, baseY, baseZ] = zoneConfig.base;
  const [dirX, dirY, dirZ] = zoneConfig.direction;

  const x = baseX + dirX * indexInZone;
  const y = baseY + dirY * indexInZone;
  const z = baseZ + dirZ * indexInZone;

  return [x, y, z];
}
