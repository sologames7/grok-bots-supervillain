import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FlotteProjet } from '@/flotte/etat';
import { pontNickel } from '@/flotte/etat';

const MAX_PROPS = 12;
const RISE_MS = 1500;

interface Slot {
  x: number;
  z: number;
}

const CRATE_SLOTS: Slot[] = [
  { x: -0.9, z: -15.6 },
  { x: 0.9, z: -15.6 },
  { x: -0.9, z: -16.8 },
  { x: 0.9, z: -16.8 },
  { x: -0.9, z: -18.0 },
  { x: 0.9, z: -18.0 },
  { x: -0.9, z: -19.2 },
  { x: 0.9, z: -19.2 },
  { x: -2.2, z: -16.8 },
  { x: 2.2, z: -16.8 },
  { x: -2.2, z: -18.0 },
  { x: 2.2, z: -18.0 },
];

const CHEST_SLOTS: Slot[] = [
  { x: -1.55, z: 3.4 },
  { x: 1.55, z: 3.4 },
  { x: -1.55, z: 2.1 },
  { x: 1.55, z: 2.1 },
  { x: -1.55, z: 0.8 },
  { x: 1.55, z: 0.8 },
  { x: -1.55, z: -0.5 },
  { x: 1.55, z: -0.5 },
  { x: -1.55, z: -1.8 },
  { x: 1.55, z: -1.8 },
  { x: -1.55, z: -3.1 },
  { x: 1.55, z: -3.1 },
];

function ease(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
}

function openChestGeometry(): THREE.BufferGeometry {
  const base = new THREE.BoxGeometry(0.78, 0.28, 0.52);
  base.translate(0, -0.06, 0);
  const lid = new THREE.BoxGeometry(0.78, 0.06, 0.46);
  lid.translate(0, 0.23, 0);
  lid.rotateX(-1.25);
  lid.translate(0, 0.16, -0.28);
  const merged = mergeGeometries([base, lid]);
  base.dispose();
  lid.dispose();
  return merged ?? new THREE.BoxGeometry(0.78, 0.42, 0.52);
}

function plate(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(8, 12, 20, 0.82)';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#f4f1ea';
    ctx.font = '600 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 18), 128, 32);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(1.1, 0.28, 1);
  sprite.visible = false;
  return sprite;
}

export class DeckProjects {
  readonly group = new THREE.Group();
  private readonly crates: THREE.InstancedMesh;
  private readonly chests: THREE.InstancedMesh;
  private readonly cratePlates: THREE.Sprite[] = [];
  private readonly chestPlates: THREE.Sprite[] = [];
  private readonly nickelLight: THREE.PointLight;
  private readonly flag: THREE.Mesh;
  private readonly flyer: THREE.Mesh;
  private rising: { from: THREE.Vector3; to: THREE.Vector3; started: number; chestIndex: number } | null = null;
  private hiddenChest = -1;
  private enCours: FlotteProjet[] = [];
  private termines: FlotteProjet[] = [];
  private readonly dummy = new THREE.Object3D();

  constructor() {
    this.group.name = 'DeckProjects';
    this.crates = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.7, 0.55, 0.55),
      new THREE.MeshLambertMaterial({ color: 0x8a6232 }),
      MAX_PROPS
    );
    this.chests = new THREE.InstancedMesh(
      openChestGeometry(),
      new THREE.MeshLambertMaterial({ color: 0xc9a24a }),
      MAX_PROPS
    );
    this.crates.name = 'ProjectCrates';
    this.chests.name = 'ProjectChests';
    this.crates.frustumCulled = false;
    this.chests.frustumCulled = false;
    this.group.add(this.crates, this.chests);

    for (let i = 0; i < MAX_PROPS; i += 1) {
      const cratePlate = plate('');
      const chestPlate = plate('');
      this.cratePlates.push(cratePlate);
      this.chestPlates.push(chestPlate);
      this.group.add(cratePlate, chestPlate);
    }

    this.nickelLight = new THREE.PointLight(0xffd27a, 0, 18, 1.4);
    this.nickelLight.position.set(0, 3.4, 2.2);
    this.group.add(this.nickelLight);

    this.flag = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.7),
      new THREE.MeshLambertMaterial({ color: 0xe0b15a, side: THREE.DoubleSide })
    );
    this.flag.position.set(0.7, 6.6, 1.2);
    this.flag.scale.y = 0.001;
    this.group.add(this.flag);

    this.flyer = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.55, 0.55),
      new THREE.MeshLambertMaterial({ color: 0xf0c36a })
    );
    this.flyer.visible = false;
    this.group.add(this.flyer);

    this.writeInstances(this.crates, [], CRATE_SLOTS, 0.82);
    this.writeInstances(this.chests, [], CHEST_SLOTS, 0.76);
  }

  apply(enCours: FlotteProjet[], termines: FlotteProjet[], risen: FlotteProjet[]): void {
    const moved = risen[0];
    const crateIndex = moved ? this.enCours.findIndex((projet) => projet.id === moved.id) : -1;
    const fromSlot = CRATE_SLOTS[Math.max(0, crateIndex)] ?? CRATE_SLOTS[0];
    this.enCours = enCours.slice(0, MAX_PROPS);
    this.termines = termines.slice(0, MAX_PROPS);
    this.writeInstances(this.crates, this.enCours, CRATE_SLOTS, 0.82);
    this.paintPlates(this.cratePlates, this.enCours, CRATE_SLOTS, 1.35);
    this.paintPlates(this.chestPlates, this.termines, CHEST_SLOTS, 1.2);

    const nickel = pontNickel({ projets_en_cours: this.enCours });
    this.nickelLight.intensity = nickel ? 2.6 : 0;
    this.flag.scale.y = nickel ? 1 : 0.001;

    if (!moved) {
      this.hiddenChest = -1;
      this.writeInstances(this.chests, this.termines, CHEST_SLOTS, 0.76);
      return;
    }
    const chestIndex = this.termines.findIndex((projet) => projet.id === moved.id);
    const slot = CHEST_SLOTS[Math.max(0, chestIndex)] ?? CHEST_SLOTS[0];
    this.hiddenChest = chestIndex;
    this.writeInstances(this.chests, this.termines, CHEST_SLOTS, 0.76, this.hiddenChest);
    this.rising = {
      from: new THREE.Vector3(fromSlot.x, 0.9, fromSlot.z),
      to: new THREE.Vector3(slot.x, 0.82, slot.z),
      started: performance.now(),
      chestIndex,
    };
    this.flyer.visible = true;
  }

  update(camera: THREE.Vector3): void {
    this.showNearest(camera);
    if (!this.rising) return;
    const t = Math.min(1, (performance.now() - this.rising.started) / RISE_MS);
    const k = ease(t);
    this.flyer.position.lerpVectors(this.rising.from, this.rising.to, k);
    this.flyer.position.y += Math.sin(k * Math.PI) * 2.2;
    if (t >= 1) {
      this.flyer.visible = false;
      this.rising = null;
      this.hiddenChest = -1;
      this.writeInstances(this.chests, this.termines, CHEST_SLOTS, 0.76);
    }
  }

  private showNearest(camera: THREE.Vector3): void {
    const plates = [
      ...this.cratePlates.map((sprite, index) => ({ sprite, slot: CRATE_SLOTS[index], live: index < this.enCours.length })),
      ...this.chestPlates.map((sprite, index) => ({ sprite, slot: CHEST_SLOTS[index], live: index < this.termines.length && index !== this.hiddenChest })),
    ];
    for (const plate of plates) {
      plate.sprite.visible = plate.live && Math.hypot(camera.x - plate.slot.x, camera.z - plate.slot.z) <= 3;
    }
  }

  private paintPlates(sprites: THREE.Sprite[], projets: FlotteProjet[], slots: Slot[], y: number): void {
    sprites.forEach((sprite, index) => {
      const projet = projets[index];
      sprite.visible = false;
      if (!projet) return;
      sprite.position.set(slots[index].x, y, slots[index].z);
      const canvas = (sprite.material as THREE.SpriteMaterial).map?.image as HTMLCanvasElement | undefined;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      ctx.clearRect(0, 0, 256, 64);
      ctx.fillStyle = 'rgba(8, 12, 20, 0.82)';
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = '#f4f1ea';
      ctx.font = '600 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(projet.nom.slice(0, 18), 128, 32);
      const texture = (sprite.material as THREE.SpriteMaterial).map;
      if (texture) texture.needsUpdate = true;
    });
  }

  private writeInstances(mesh: THREE.InstancedMesh, projets: FlotteProjet[], slots: Slot[], y: number, hideIndex = -1): void {
    for (let i = 0; i < MAX_PROPS; i += 1) {
      const slot = slots[i];
      if (i < projets.length && i !== hideIndex) {
        this.dummy.position.set(slot.x, y, slot.z);
        this.dummy.scale.set(1, 1, 1);
      } else {
        this.dummy.position.set(0, 0, 0);
        this.dummy.scale.set(0, 0, 0);
      }
      const faceAisle = slots === CHEST_SLOTS ? (slot.x < 0 ? Math.PI / 2 : -Math.PI / 2) : 0;
      this.dummy.rotation.set(0, faceAisle, 0);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.count = MAX_PROPS;
    mesh.computeBoundingSphere();
  }
}
