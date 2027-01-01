import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COUNCIL_SURFACE } from './lot1';

export interface DisplaySurface {
  name: string;
  material: string;
}

/** The 15 named display planes and the material each one owns. */
export const DISPLAY_SURFACES: DisplaySurface[] = [
  { name: 'Render_Screen_01', material: 'Render_Screen_01_Mat' },
  { name: 'Render_Screen_02', material: 'Render_Screen_02_Mat' },
  { name: 'Render_Screen_03', material: 'Render_Screen_03_Mat' },
  { name: 'Render_Screen_04', material: 'Render_Screen_04_Mat' },
  { name: 'Render_Screen_05', material: 'Render_Screen_05_Mat' },
  { name: 'Render_Screen_06', material: 'Render_Screen_06_Mat' },
  { name: 'Render_Screen_Video', material: 'Render_Screen_Video_Mat' },
  { name: 'Render_Frame_01', material: 'Render_Frame_01_Mat' },
  { name: 'Render_Frame_02', material: 'Render_Frame_02_Mat' },
  { name: 'Render_Frame_03', material: 'Render_Frame_03_Mat' },
  { name: 'Render_Frame_04', material: 'Render_Frame_04_Mat' },
  { name: 'Render_Frame_05', material: 'Render_Frame_05_Mat' },
  { name: 'Render_Frame_06', material: 'Render_Frame_06_Mat' },
  { name: 'Vision_Board', material: 'Vision_Board_Image' },
  { name: 'Brainstorm_Board', material: 'Brainstorm_Board_Image' },
];

export class SurfaceRegistry {
  private materials = new Map<string, THREE.MeshStandardMaterial>();

  registerFrom(root: THREE.Object3D, options: { clear?: boolean } = {}): void {
    if (options.clear !== false) this.materials.clear();
    for (const surface of [...DISPLAY_SURFACES, COUNCIL_SURFACE]) {
      const node = root.getObjectByName(surface.name);
      if (!(node instanceof THREE.Mesh)) continue;
      const source = Array.isArray(node.material) ? node.material[0] : node.material;
      const material = source instanceof THREE.MeshStandardMaterial
        ? source
        : new THREE.MeshStandardMaterial();
      if (material.name !== surface.material) material.name = surface.material;
      node.material = material;
      this.materials.set(surface.name, material);
    }
  }

  has(name: string): boolean {
    return this.materials.has(name);
  }

  materialOf(name: string): THREE.MeshStandardMaterial | null {
    return this.materials.get(name) ?? null;
  }

  setSurfaceTexture(name: string, texture: THREE.Texture): boolean {
    const material = this.materials.get(name);
    if (!material) return false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    material.map = texture;
    material.emissive = new THREE.Color(0xffffff);
    material.emissiveMap = texture;
    material.emissiveIntensity = Math.max(material.emissiveIntensity, 0.85);
    material.needsUpdate = true;
    return true;
  }
}

const KEEP_SEPARATE = /^(Door_|Avatar_|Render_Screen_Council_01)/;
const REGISTERED_SURFACES = [...DISPLAY_SURFACES, COUNCIL_SURFACE];
const DECK_SHELL = /^(Wall_|Floor_|Cutaway_|Door_)/;

function deckShell(object: THREE.Object3D): boolean {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (DECK_SHELL.test(current.name)) return true;
    current = current.parent;
  }
  return false;
}

export function stripDeckLights(root: THREE.Object3D): number {
  const doomed: THREE.Object3D[] = [];
  root.traverse((child) => {
    if (child instanceof THREE.Light) doomed.push(child);
  });
  for (const light of doomed) light.parent?.remove(light);
  return doomed.length;
}

function keptSeparate(object: THREE.Object3D): boolean {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (KEEP_SEPARATE.test(current.name) || REGISTERED_SURFACES.some((surface) => surface.name === current?.name)) return true;
    current = current.parent;
  }
  return false;
}

/** Bake static meshes that share a material into one draw call. Display planes, doors, and avatars stay separate. */
export function mergeStaticMeshes(root: THREE.Object3D): number {
  const keep = new Set(REGISTERED_SURFACES.map((surface) => surface.name));
  const buckets = new Map<string, Array<{ mesh: THREE.Mesh; geometry: THREE.BufferGeometry }>>();
  root.updateMatrixWorld(true);
  const inverseRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();

  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || keep.has(child.name) || keptSeparate(child)) return;
    if (Array.isArray(child.material)) return;
    const geometry = child.geometry.clone();
    const relative = new THREE.Matrix4().multiplyMatrices(inverseRoot, child.matrixWorld);
    geometry.applyMatrix4(relative);
    const materialKey = child.material.name || child.material.uuid;
    const part = deckShell(child) ? 'shell' : 'interior';
    child.userData.deckInterior = part === 'interior';
    const signature = `${part}|${materialKey}|${Object.keys(geometry.attributes).sort().join(',')}`;
    const list = buckets.get(signature) ?? [];
    list.push({ mesh: child, geometry });
    buckets.set(signature, list);
  });

  let merged = 0;
  for (const entries of buckets.values()) {
    if (entries.length < 2) {
      for (const entry of entries) entry.geometry.dispose();
      continue;
    }
    const geometry = mergeGeometries(entries.map((entry) => entry.geometry), false);
    for (const entry of entries) entry.geometry.dispose();
    if (!geometry) continue;
    const material = entries[0].mesh.material as THREE.Material;
    const combined = new THREE.Mesh(geometry, material);
    combined.name = `Merged_${material.name || 'deck'}`;
    combined.castShadow = false;
    combined.receiveShadow = false;
    combined.userData.deckInterior = entries[0].mesh.userData.deckInterior === true;
    root.add(combined);
    for (const entry of entries) entry.mesh.parent?.remove(entry.mesh);
    merged += entries.length;
  }
  return merged;
}

/** Physical materials cost more on a phone. The deck only needs the standard maps. */
export function simplifyDeckMaterials(root: THREE.Object3D): number {
  let converted = 0;
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) return;
    const source = child.material;
    if (!(source instanceof THREE.MeshPhysicalMaterial)) return;
    const material = new THREE.MeshStandardMaterial({
      name: source.name,
      color: source.color,
      map: source.map,
      emissive: source.emissive,
      emissiveMap: source.emissiveMap,
      emissiveIntensity: source.emissiveIntensity,
      roughness: source.roughness,
      metalness: source.metalness,
      normalMap: source.normalMap,
      aoMap: source.aoMap,
      transparent: source.transparent,
      opacity: source.opacity,
      side: source.side,
    });
    child.material = material;
    converted += 1;
  });
  const shared = new Map<string, THREE.MeshStandardMaterial>();
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) return;
    if (!(child.material instanceof THREE.MeshStandardMaterial) || !child.material.name) return;
    const existing = shared.get(child.material.name);
    if (existing) child.material = existing;
    else shared.set(child.material.name, child.material);
  });
  return converted;
}

export function stripHugeLights(root: THREE.Object3D, maxIntensity = 20): number {
  const doomed: THREE.Object3D[] = [];
  root.traverse((child) => {
    if (child instanceof THREE.Light && child.intensity > maxIntensity) doomed.push(child);
  });
  for (const light of doomed) light.parent?.remove(light);
  return doomed.length;
}
