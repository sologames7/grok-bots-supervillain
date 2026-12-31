import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  BOAT_DECK_TOP,
  COMMAND_DECK_ROTATION_Y,
  COMMAND_DECK_Z,
  commandDeckPosition,
  raftOverlapsCommandDeck,
  sternPlatformSize,
} from '../src/command/placement';
import { DISPLAY_SURFACES, SurfaceRegistry, mergeStaticMeshes } from '../src/command/surfaces';
import { layoutRaft } from '../src/raft/layout';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { normalizeFleet, type FleetData } from '../src/types/fleet';

describe('command deck placement', () => {
  it('keeps the handoff stern sign and lifts the root onto this deck', () => {
    expect(commandDeckPosition()).toEqual([0, BOAT_DECK_TOP + 0.16, COMMAND_DECK_Z]);
    expect(COMMAND_DECK_Z).toBe(15.55);
    expect(COMMAND_DECK_ROTATION_Y).toBe(Math.PI);
    const platform = sternPlatformSize();
    expect(platform.width).toBe(17);
    expect(platform.depth).toBe(10);
    expect(platform.y + platform.height / 2).toBeCloseTo(BOAT_DECK_TOP);
  });

  it('keeps raft slots off the command deck footprint', () => {
    const fleet = normalizeFleet(
      JSON.parse(readFileSync(resolve(__dirname, '../public/data/fleet.example.json'), 'utf8')) as FleetData
    );
    const layout = layoutRaft(fleet.agents);
    for (const module of layout.modules) {
      expect(raftOverlapsCommandDeck(module.slot.x, module.slot.z)).toBe(false);
    }
  });
});

describe('display surface registry', () => {
  it('maps the 15 named surfaces and swaps map plus emissive texture', () => {
    expect(DISPLAY_SURFACES).toHaveLength(15);
    const root = new THREE.Group();
    for (const surface of DISPLAY_SURFACES) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshStandardMaterial({ name: surface.material })
      );
      mesh.name = surface.name;
      root.add(mesh);
    }
    const registry = new SurfaceRegistry();
    registry.registerFrom(root);
    expect(registry.has('Render_Screen_Video')).toBe(true);
    expect(registry.materialOf('Vision_Board')?.name).toBe('Vision_Board_Image');

    const texture = new THREE.Texture();
    expect(registry.setSurfaceTexture('Render_Screen_Video', texture)).toBe(true);
    const material = registry.materialOf('Render_Screen_Video');
    expect(material?.map).toBe(texture);
    expect(material?.emissiveMap).toBe(texture);
    expect(registry.setSurfaceTexture('Missing_Screen', texture)).toBe(false);
  });

  it('merges static deck meshes and keeps doors, avatars, and screens apart', () => {
    const root = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ name: 'Wood' });
    for (const name of ['Wall_A', 'Wall_B', 'Door_Entree', 'Avatar_Captain', 'Render_Screen_Video']) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
      mesh.name = name;
      root.add(mesh);
    }
    expect(mergeStaticMeshes(root)).toBe(2);
    expect(root.getObjectByName('Door_Entree')).toBeTruthy();
    expect(root.getObjectByName('Avatar_Captain')).toBeTruthy();
    expect(root.getObjectByName('Render_Screen_Video')).toBeTruthy();
    expect(root.getObjectByName('Wall_A')).toBeUndefined();
  });
});
