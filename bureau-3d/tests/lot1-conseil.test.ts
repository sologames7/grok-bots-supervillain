import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  COUNCIL_SURFACE,
  LOT1_LIFT_Y,
  arrivalWorldPosition,
  crossedDoor,
  liftLot1Root,
  lot1Enabled,
  setDoorMoveMode,
} from '../src/command/lot1';
import { DISPLAY_SURFACES, SurfaceRegistry } from '../src/command/surfaces';

function glbNodeNames(path: string): string[] {
  const data = readFileSync(path);
  const jsonLength = data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, 20 + jsonLength).toString('utf8')) as { nodes?: Array<{ name?: string }> };
  return (json.nodes ?? []).map((node) => node.name ?? '');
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
    door.add(veil, frame, dot);
    setDoorMoveMode(door, false);
    expect(frame.visible).toBe(false);
    expect(dot.visible).toBe(false);
    expect(veil.visible).toBe(true);
    expect((veil.material as THREE.MeshStandardMaterial).opacity).toBeLessThan(0.12);
    setDoorMoveMode(door, true);
    expect(frame.visible).toBe(true);
    expect(dot.visible).toBe(true);
  });

  it('keeps the 15 command screens and the council screen in the shipped models', () => {
    const command = glbNodeNames(resolve(__dirname, '../public/models/command_deck.glb'));
    for (const surface of DISPLAY_SURFACES) expect(command).toContain(surface.name);
    expect(command).toContain('Spot_Office_Vision_1_Light');
    expect(command).toContain('Spot_Gallery_Back_01_Light');
    const lot1 = glbNodeNames(resolve(__dirname, '../public/models/lot1_entree_conseil.glb'));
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
