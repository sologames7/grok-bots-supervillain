import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  COUNCIL_SURFACE,
  DOOR_REST_OPACITY,
  LOT1_LIFT_Y,
  arrivalWorldPosition,
  crossedDoor,
  liftLot1Root,
  lot1Enabled,
  orientScreenTexture,
  setDoorMoveMode,
} from '../src/command/lot1';
import { DISPLAY_SURFACES, SurfaceRegistry } from '../src/command/surfaces';

function glbNodeNames(path: string): string[] {
  const data = readFileSync(resolve(__dirname, '..', path));
  const jsonLength = data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, 20 + jsonLength).toString('utf8')) as { nodes?: Array<{ name?: string }> };
  return (json.nodes ?? []).map((node) => node.name ?? '');
}

type GltfJson = {
  nodes: Array<{ name?: string; mesh?: number; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[] }>;
  meshes: Array<{ primitives: Array<{ attributes: { POSITION: number; NORMAL?: number; TEXCOORD_0?: number } }> }>;
  accessors: Array<{ bufferView: number; componentType: number; count: number; type: string; byteOffset?: number }>;
  bufferViews: Array<{ byteOffset?: number; byteStride?: number }>;
};

function readGlb(path: string): { json: GltfJson; bin: Buffer } {
  const data = readFileSync(resolve(__dirname, '..', path));
  const jsonLength = data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, 20 + jsonLength).toString('utf8')) as GltfJson;
  const bin = data.subarray(20 + jsonLength + 8);
  return { json, bin };
}

function readAccessor(json: GltfJson, bin: Buffer, index: number): number[][] {
  const acc = json.accessors[index];
  const view = json.bufferViews[acc.bufferView];
  const comps = acc.type === 'VEC2' ? 2 : 3;
  const start = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const stride = view.byteStride || comps * 4;
  const rows: number[][] = [];
  for (let i = 0; i < acc.count; i += 1) {
    const row: number[] = [];
    for (let c = 0; c < comps; c += 1) row.push(bin.readFloatLE(start + i * stride + c * 4));
    rows.push(row);
  }
  return rows;
}

function nodeMatrix(node: GltfJson['nodes'][number]): THREE.Matrix4 {
  const matrix = new THREE.Matrix4();
  if (node.matrix) {
    matrix.fromArray(node.matrix);
    return matrix;
  }
  matrix.compose(
    new THREE.Vector3(...(node.translation ?? [0, 0, 0])),
    new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
    new THREE.Vector3(...(node.scale ?? [1, 1, 1]))
  );
  return matrix;
}

function readScreen(path: string, name: string): {
  normal: [number, number, number];
  center: [number, number, number];
  normalFacesInterior: boolean;
  uvTopIsZero: boolean;
} {
  const { json, bin } = readGlb(path);
  const parent = new Map<number, number>();
  json.nodes.forEach((node, index) => {
    for (const child of node.children ?? []) parent.set(child, index);
  });
  const index = json.nodes.findIndex((node) => node.name === name);
  const node = json.nodes[index];
  if (!node || node.mesh === undefined) throw new Error(`missing screen ${name}`);
  const chain: number[] = [];
  let cursor: number | undefined = index;
  while (cursor !== undefined) {
    chain.push(cursor);
    cursor = parent.get(cursor);
  }
  const world = new THREE.Matrix4();
  for (let i = chain.length - 1; i >= 0; i -= 1) world.multiply(nodeMatrix(json.nodes[chain[i]]));
  const prim = json.meshes[node.mesh].primitives[0];
  const positions = readAccessor(json, bin, prim.attributes.POSITION);
  const normals = prim.attributes.NORMAL === undefined ? [] : readAccessor(json, bin, prim.attributes.NORMAL);
  const uvs = prim.attributes.TEXCOORD_0 === undefined ? [] : readAccessor(json, bin, prim.attributes.TEXCOORD_0);
  const normal = new THREE.Vector3(...(normals[0] ?? [0, 0, 1])).transformDirection(world);
  const center = new THREE.Vector3();
  for (const position of positions) center.add(new THREE.Vector3(...position).applyMatrix4(world));
  center.multiplyScalar(1 / positions.length);
  let topY = -Infinity;
  let topV = 0;
  positions.forEach((position, i) => {
    const worldPos = new THREE.Vector3(...position).applyMatrix4(world);
    if (worldPos.y > topY) {
      topY = worldPos.y;
      topV = uvs[i]?.[1] ?? 1;
    }
  });
  const interior = name.startsWith('Render_Frame_05') || name.startsWith('Render_Frame_06') || name === 'Brainstorm_Board'
    ? new THREE.Vector3(center.x + 1, center.y, center.z)
    : name.startsWith('Render_Screen_0') || name === 'Render_Screen_Council_01'
      ? new THREE.Vector3(center.x - 1, center.y, center.z)
      : new THREE.Vector3(center.x, center.y, center.z + 1);
  const towardInterior = interior.sub(center).normalize();
  return {
    normal: [normal.x, normal.y, normal.z],
    center: [center.x, center.y, center.z],
    normalFacesInterior: normal.dot(towardInterior) > 0.9,
    uvTopIsZero: topV < 0.1,
  };
}

describe('lot1 council switch', () => {
  it('loads the council only when lot1=1', () => {
    expect(lot1Enabled('')).toBe(false);
    expect(lot1Enabled('?demo=1')).toBe(false);
    expect(lot1Enabled('?lot1=0')).toBe(false);
    expect(lot1Enabled('?demo=1&lot1=1')).toBe(true);
  });

  it('raises every lot-1 root by 0.54 and leaves X and Z unchanged', () => {
    expect(LOT1_LIFT_Y).toBe(0.54);
    expect(liftLot1Root({ x: 0, y: 0, z: 0 })).toEqual({ x: 0, y: 0.54, z: 0 });
    expect(liftLot1Root({ x: -4.6, y: -0.16, z: 20.35 })).toEqual({ x: -4.6, y: 0.38, z: 20.35 });
    expect(liftLot1Root({ x: 0, y: 0.5, z: 8 })).toEqual({ x: 0, y: 1.04, z: 8 });
  });

  it('reads the arrival anchor after the lift', () => {
    const root = new THREE.Group();
    root.position.set(0, LOT1_LIFT_Y, 0);
    const anchor = new THREE.Object3D();
    anchor.name = 'Anchor_Command_Arrival';
    anchor.position.set(3.4, 0, 11.3);
    root.add(anchor);
    root.updateMatrixWorld(true);
    const arrival = arrivalWorldPosition(anchor);
    expect(arrival.x).toBeCloseTo(3.4);
    expect(arrival.y).toBeCloseTo(0.54);
    expect(arrival.z).toBeCloseTo(11.3);
  });

  it('registers the council screen beside the 15 command surfaces', () => {
    expect(DISPLAY_SURFACES).toHaveLength(15);
    const root = new THREE.Group();
    for (const surface of [...DISPLAY_SURFACES, COUNCIL_SURFACE]) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshStandardMaterial({ name: surface.material })
      );
      mesh.name = surface.name;
      root.add(mesh);
    }
    const command = new THREE.Group();
    for (const surface of DISPLAY_SURFACES) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshStandardMaterial({ name: surface.material })
      );
      mesh.name = surface.name;
      command.add(mesh);
    }
    const registry = new SurfaceRegistry();
    registry.registerFrom(command);
    for (const surface of DISPLAY_SURFACES) expect(registry.has(surface.name)).toBe(true);
    registry.registerFrom(root, { clear: false });
    for (const surface of DISPLAY_SURFACES) expect(registry.has(surface.name)).toBe(true);
    expect(registry.has('Render_Screen_Council_01')).toBe(true);
    expect(registry.materialOf('Render_Screen_Council_01')?.name).toBe('Render_Screen_Council_01_Mat');
  });

  it('hides the dotted frame at rest and shows it in move mode', () => {
    const door = new THREE.Group();
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.4 }));
    veil.name = 'Door_Invisible_Veil';
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    frame.name = 'Door_Invisible_Frame';
    const dot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial());
    dot.name = 'Door_Invisible_Dot_01';
    const shimmer = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.2 }));
    shimmer.name = 'Door_Invisible_Shimmer_1';
    door.add(veil, frame, dot, shimmer);
    setDoorMoveMode(door, false);
    expect(frame.visible).toBe(false);
    expect(dot.visible).toBe(false);
    expect(veil.visible).toBe(true);
    expect(shimmer.visible).toBe(true);
    expect((veil.material as THREE.MeshStandardMaterial).opacity).toBe(DOOR_REST_OPACITY);
    expect(DOOR_REST_OPACITY).toBeGreaterThanOrEqual(0.2);
    expect(DOOR_REST_OPACITY).toBeLessThanOrEqual(0.25);
    setDoorMoveMode(door, true);
    expect(frame.visible).toBe(true);
    expect(dot.visible).toBe(true);
  });

  it('keeps council and command screen textures upright on glTF UVs', () => {
    const texture = orientScreenTexture(new THREE.Texture());
    expect(texture.flipY).toBe(false);
    const council = readScreen('public/models/lot1_entree_conseil.glb', 'Render_Screen_Council_01');
    expect(council.normal[0]).toBeLessThan(-0.9);
    expect(council.center[0]).toBeGreaterThan(0);
    const deck = [
      'Render_Screen_01', 'Render_Screen_02', 'Render_Screen_03', 'Render_Screen_04', 'Render_Screen_05', 'Render_Screen_06',
      'Render_Screen_Video',
      'Render_Frame_01', 'Render_Frame_02', 'Render_Frame_03', 'Render_Frame_04', 'Render_Frame_05', 'Render_Frame_06',
      'Vision_Board', 'Brainstorm_Board',
    ];
    expect(deck).toHaveLength(15);
    for (const name of deck) {
      const screen = readScreen('public/models/command_deck.glb', name);
      expect(screen.normalFacesInterior, name).toBe(true);
      expect(screen.uvTopIsZero, name).toBe(true);
    }
    expect(council.uvTopIsZero).toBe(true);
  });

  it('keeps the 15 command screens and the council screen in the shipped models', () => {
    const command = glbNodeNames('public/models/command_deck.glb');
    for (const surface of DISPLAY_SURFACES) expect(command).toContain(surface.name);
    expect(command).toContain('Spot_Office_Vision_1_Light');
    expect(command).toContain('Spot_Gallery_Back_01_Light');
    const lot1 = glbNodeNames('public/models/lot1_entree_conseil.glb');
    expect(lot1).toContain('Render_Screen_Council_01');
    expect(lot1).toContain('Anchor_Command_Arrival');
    expect(lot1).toContain('Door_Invisible');
    expect(lot1).toContain('Avatar_Captain_Floating');
  });

  it('detects a crossing of the invisible door', () => {
    const door = { x: -4.6, z: 20.35 };
    expect(crossedDoor({ x: -4.6, z: 20.8 }, { x: -4.6, z: 19.9 }, door)).toBe(true);
    expect(crossedDoor({ x: -2, z: 20.8 }, { x: -2, z: 19.9 }, door)).toBe(false);
  });
});
