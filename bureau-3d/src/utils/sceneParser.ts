import { Object3D, Vector3 } from 'three';
import type { SceneNode, StationPosition } from '@/types';
import { FALLBACK_POSITIONS } from '@/types';

export function parseSceneNodes(scene: Object3D): SceneNode[] {
  const nodes: SceneNode[] = [];

  scene.traverse((object) => {
    if (!object.name || object.name.startsWith('_')) return;

    let category: SceneNode['category'] = 'other';
    const name = object.name;

    if (name.includes('Wall_Partition') || name.includes('Wall_Exterior')) {
      category = 'wall';
    } else if (
      name.includes('Floor') ||
      name.includes('Ceiling') ||
      name.includes('Reference_Grid')
    ) {
      category = 'structure';
    } else if (name.startsWith('Bot_') || name === 'CEO_Center') {
      category = 'station';
    }

    if (category !== 'other' || name.includes('Window') || name.includes('Frame')) {
      nodes.push({
        name,
        object,
        visible: object.visible,
        category,
      });
    }
  });

  return nodes;
}

export function findStationPositions(scene: Object3D): Map<string, StationPosition> {
  const positions = new Map<string, StationPosition>();
  const stationIds = ['CEO_Center', ...Array.from({ length: 16 }, (_, i) => `Bot_${String(i + 1).padStart(2, '0')}`)];

  stationIds.forEach((id) => {
    const fallback = FALLBACK_POSITIONS[id] || [0, 0, 0.5];
    positions.set(id, {
      id,
      position: new Vector3(...fallback),
      found: false,
    });
  });

  scene.traverse((object) => {
    const name = object.name;
    if (stationIds.includes(name)) {
      const worldPos = new Vector3();
      object.getWorldPosition(worldPos);
      worldPos.z += 1.5;
      positions.set(name, {
        id: name,
        position: worldPos,
        found: true,
      });
    }
  });

  return positions;
}

export function getToggleableObjects(nodes: SceneNode[]): SceneNode[] {
  const toggleable = new Set([
    'Wall_Partition_North',
    'Wall_Partition_East',
    'Wall_Partition_South',
    'Wall_Partition_West',
    'Wall_Exterior_North',
    'Wall_Exterior_East',
    'Wall_Exterior_South',
    'Wall_Exterior_West',
    'Ceiling_Perimeter_Frame',
    'Reference_Grid_1m',
  ]);

  return nodes.filter((node) => toggleable.has(node.name) || node.name.includes('Partition'));
}
