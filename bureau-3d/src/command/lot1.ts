import * as THREE from 'three';

/** Lot 1 roots rise by the real boat deck top. No X/Z offset. */
export const LOT1_LIFT_Y = 0.54;

export const LOT1_ROOT_NAMES = ['Lot1_Entree_Conseil', 'Door_Invisible', 'Avatar_Captain_Floating'] as const;

export const COMMAND_SPOT_NAMES = ['Spot_Office_Vision_1_Light', 'Spot_Gallery_Back_01_Light'] as const;
export const LOT1_SPOT_NAMES = ['Spot_Council_Table_Light', 'Spot_Stern_Arrival_Light'] as const;

export const COUNCIL_SURFACE = { name: 'Render_Screen_Council_01', material: 'Render_Screen_Council_01_Mat' };

export function lot1Enabled(search: string): boolean {
  return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('lot1') === '1';
}

/** Raise one lot-1 root. X and Z stay as exported. */
export function liftLot1Root(position: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  return { x: position.x, y: position.y + LOT1_LIFT_Y, z: position.z };
}

export function arrivalWorldPosition(anchor: THREE.Object3D): THREE.Vector3 {
  const world = new THREE.Vector3();
  anchor.getWorldPosition(world);
  return world;
}

export function keepExportedSpots(root: THREE.Object3D, allowed: readonly string[]): number {
  const names = new Set(allowed);
  const doomed: THREE.Object3D[] = [];
  root.traverse((child) => {
    if (child instanceof THREE.Light && !names.has(child.name)) doomed.push(child);
  });
  for (const light of doomed) light.parent?.remove(light);
  return doomed.length;
}

/** Same ceiling as the earlier deck filter: intensities above 20 are brought back down. */
export function filterHugeLights(root: THREE.Object3D, maxIntensity = 20): number {
  let filtered = 0;
  root.traverse((child) => {
    if (child instanceof THREE.Light && child.intensity > maxIntensity) {
      child.intensity = maxIntensity;
      filtered += 1;
    }
  });
  return filtered;
}

export function captainBobOffset(time: number, hover = 0.08): number {
  return Math.sin(time * 1.6) * hover;
}

/** Resting veil stays discreet and still readable against the dark stern. */
export const DOOR_REST_OPACITY = 0.22;
export const DOOR_MOVE_OPACITY = 0.28;

export function setDoorMoveMode(door: THREE.Object3D, moving: boolean): void {
  door.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (child.name === 'Door_Invisible_Veil') {
      child.visible = true;
      const material = child.material;
      if (!Array.isArray(material) && 'opacity' in material) {
        material.transparent = true;
        material.opacity = moving ? DOOR_MOVE_OPACITY : DOOR_REST_OPACITY;
        material.depthWrite = false;
        if ('emissive' in material && material.emissive instanceof THREE.Color) {
          material.emissive.setHex(0x8eb7ff);
          material.emissiveIntensity = moving ? 0.7 : 0.42;
        }
        material.needsUpdate = true;
      }
      return;
    }
    if (child.name.startsWith('Door_Invisible_Dot_') || child.name === 'Door_Invisible_Frame') {
      child.visible = moving;
      return;
    }
    if (child.name.startsWith('Door_Invisible_Shimmer_')) {
      child.visible = true;
      const material = child.material;
      if (!Array.isArray(material) && 'opacity' in material) {
        material.transparent = true;
        material.depthWrite = false;
        if ('emissive' in material && material.emissive instanceof THREE.Color) {
          material.emissive.setHex(0x7ad7ff);
          material.emissiveIntensity = 0.85;
        }
        material.needsUpdate = true;
      }
    }
  });
}

/** Slow rim pulse so the arch stays findable while the dotted frame stays hidden. */
export function pulseDoorShimmer(door: THREE.Object3D, time: number): void {
  const wave = 0.5 + 0.5 * Math.sin(time * 0.65);
  door.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.name.startsWith('Door_Invisible_Shimmer_')) return;
    const material = child.material;
    if (Array.isArray(material) || !('opacity' in material)) return;
    material.transparent = true;
    material.opacity = 0.16 + wave * 0.28;
    if ('emissiveIntensity' in material) material.emissiveIntensity = 0.45 + wave * 0.7;
  });
}

/**
 * glTF screen UVs put V=0 at the top. A canvas texture keeps that orientation
 * only when flipY is false, the same rule already used by the gare screen.
 */
export function orientScreenTexture(texture: THREE.Texture): THREE.Texture {
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function crossedDoor(
  previous: { x: number; z: number },
  next: { x: number; z: number },
  door: { x: number; z: number },
  halfWidth = 0.85
): boolean {
  if (Math.abs(next.x - door.x) > halfWidth && Math.abs(previous.x - door.x) > halfWidth) return false;
  const before = previous.z - door.z;
  const after = next.z - door.z;
  return before === 0 || after === 0 || Math.sign(before) !== Math.sign(after);
}
