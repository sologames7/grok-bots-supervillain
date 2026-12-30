import { Object3D, Vector3 } from 'three';
import type { SceneNode, StationPosition, BotAgent } from '@/types';
import { FALLBACK_POSITIONS, generateDynamicPosition } from '@/types';

const BEACON_HEIGHT_OFFSET = 1.15;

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

export function findStationPositions(scene: Object3D, agents?: BotAgent[]): Map<string, StationPosition> {
  const positions = new Map<string, StationPosition>();

  const glbNodes = new Map<string, Vector3>();
  scene.traverse((object) => {
    if (object.name.startsWith('Bot_') || object.name === 'CEO_Center') {
      const worldPos = new Vector3();
      object.getWorldPosition(worldPos);
      worldPos.y += BEACON_HEIGHT_OFFSET;
      glbNodes.set(object.name, worldPos);
    }
  });

  const agentIds = agents
    ? agents.map((a) => a.id)
    : ['CEO_Center', ...Array.from({ length: 16 }, (_, i) => `Bot_${String(i + 1).padStart(2, '0')}`)];

  const zoneIndices: Record<string, number> = {};

  agentIds.forEach((id) => {
    if (glbNodes.has(id)) {
      positions.set(id, {
        id,
        position: glbNodes.get(id)!,
        found: true,
      });
    } else if (FALLBACK_POSITIONS[id]) {
      const [x, y, z] = FALLBACK_POSITIONS[id];
      positions.set(id, {
        id,
        position: new Vector3(x, y + BEACON_HEIGHT_OFFSET, z),
        found: false,
      });
    } else {
      const agent = agents?.find((a) => a.id === id);
      const zone = agent?.zone || 'Center';
      const index = zoneIndices[zone] || 0;
      zoneIndices[zone] = index + 1;

      const [x, y, z] = generateDynamicPosition(zone, index);
      positions.set(id, {
        id,
        position: new Vector3(x, y + BEACON_HEIGHT_OFFSET, z),
        found: false,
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
