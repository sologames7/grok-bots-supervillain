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
    position: [16, 20, 20],
    target: [0, 0, 0],
  },
  {
    name: "God's-Eye",
    position: [0, 0.1, 25],
    target: [0, 0, 0],
  },
  {
    name: 'CEO Center',
    position: [3, -4, 3],
    target: [0, 0, 0.75],
  },
  {
    name: 'Reset',
    position: [16, 20, 20],
    target: [0, 0, 0],
  },
];

export const FALLBACK_POSITIONS: Record<string, [number, number, number]> = {
  CEO_Center: [0, 0, 0.5],
  Bot_01: [-3.9, 4.35, 0.5],
  Bot_02: [-1.3, 4.35, 0.5],
  Bot_03: [1.3, 4.35, 0.5],
  Bot_04: [3.9, 4.35, 0.5],
  Bot_05: [6.35, 2.7, 0.5],
  Bot_06: [6.35, 0.9, 0.5],
  Bot_07: [6.35, -0.9, 0.5],
  Bot_08: [6.35, -2.7, 0.5],
  Bot_09: [3.9, -4.35, 0.5],
  Bot_10: [1.3, -4.35, 0.5],
  Bot_11: [-1.3, -4.35, 0.5],
  Bot_12: [-3.9, -4.35, 0.5],
  Bot_13: [-6.35, -2.7, 0.5],
  Bot_14: [-6.35, -0.9, 0.5],
  Bot_15: [-6.35, 0.9, 0.5],
  Bot_16: [-6.35, 2.7, 0.5],
};

export const ZONE_POSITIONS: Record<string, { base: [number, number]; direction: [number, number]; spacing: number }> = {
  Center: { base: [0, 0], direction: [0, 0], spacing: 0 },
  North: { base: [-5.2, 4.35], direction: [2.6, 0], spacing: 2.6 },
  East: { base: [6.35, 4.05], direction: [0, -1.8], spacing: 1.8 },
  South: { base: [5.2, -4.35], direction: [-2.6, 0], spacing: 2.6 },
  West: { base: [-6.35, -4.05], direction: [0, 1.8], spacing: 1.8 },
};

export function generateDynamicPosition(zone: string, indexInZone: number): [number, number, number] {
  const zoneConfig = ZONE_POSITIONS[zone];
  if (!zoneConfig || zone === 'Center') {
    return [0, 0, 0.5];
  }

  const [baseX, baseY] = zoneConfig.base;
  const [dirX, dirY] = zoneConfig.direction;

  const x = baseX + dirX * indexInZone;
  const y = baseY + dirY * indexInZone;

  return [x, y, 0.5];
}
