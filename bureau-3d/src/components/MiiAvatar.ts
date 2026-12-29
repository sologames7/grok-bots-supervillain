import * as THREE from 'three';
import type { BotAgent, MiiAppearance, BotStatus } from '@/types';
import { DEFAULT_MII, ZONE_COLORS } from '@/types';

const STATUS_COLORS: Record<BotStatus, number> = {
  active: 0x22c55e,
  idle: 0x3b82f6,
  blocked: 0xef4444,
  offline: 0x6b7280,
  archived: 0x4b5563,
};

export type MiiAnimationState = 'active' | 'idle' | 'blocked' | 'offline' | 'archived' | 'grabbed' | 'landing';

export class MiiAvatar extends THREE.Group {
  private agent: BotAgent;
  private mii: MiiAppearance;

  private head: THREE.Group;
  private body: THREE.Mesh;
  private leftArm: THREE.Group;
  private rightArm: THREE.Group;
  private leftLeg: THREE.Mesh;
  private rightLeg: THREE.Mesh;
  private statusRing: THREE.Mesh;
  private nameSprite: THREE.Sprite;
  private highlightRing: THREE.Mesh;

  private animState: MiiAnimationState = 'idle';
  private landingTime: number = 0;

  constructor(agent: BotAgent) {
    super();
    this.agent = agent;
    this.mii = agent.mii || { ...DEFAULT_MII, shirtColor: ZONE_COLORS[agent.zone] || DEFAULT_MII.shirtColor };
    this.name = `Mii_${agent.id}`;
    this.userData.agentId = agent.id;

    this.head = this.createHead();
    this.body = this.createBody();
    this.leftArm = this.createArm(-0.35);
    this.rightArm = this.createArm(0.35);
    this.leftLeg = this.createLeg(-0.12);
    this.rightLeg = this.createLeg(0.12);
    this.statusRing = this.createStatusRing();
    this.highlightRing = this.createHighlightRing();
    this.nameSprite = this.createNameSprite();

    this.add(this.head);
    this.add(this.body);
    this.add(this.leftArm);
    this.add(this.rightArm);
    this.add(this.leftLeg);
    this.add(this.rightLeg);
    this.add(this.statusRing);
    this.add(this.highlightRing);
    this.add(this.nameSprite);

    this.setAnimationState(agent.status === 'archived' ? 'archived' : agent.status);
    this.applyArchivedLook(agent.status === 'archived');
  }

  private applyArchivedLook(archived: boolean): void {
    this.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.forEach((material) => {
        material.transparent = archived;
        material.opacity = archived ? 0.38 : 1;
      });
    });
    this.nameSprite.material.opacity = archived ? 0.45 : 1;
  }

  setLabelScale(scale: number): void {
    this.nameSprite.scale.set(1.5 * scale, 0.375 * scale, 1);
  }

  setHighlighted(highlighted: boolean): void {
    this.highlightRing.visible = highlighted;
  }

  private createHighlightRing(): THREE.Mesh {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.52, 20),
      new THREE.MeshBasicMaterial({ color: 0x7ee7f2, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    ring.visible = false;
    return ring;
  }

  private createHead(): THREE.Group {
    const headGroup = new THREE.Group();
    headGroup.position.y = 1.1;

    const headMat = new THREE.MeshStandardMaterial({ color: this.mii.skinColor, roughness: 0.6 });
    const headGeo = new THREE.SphereGeometry(0.28, 24, 24);
    const headMesh = new THREE.Mesh(headGeo, headMat);
    headGroup.add(headMesh);

    this.addFace(headGroup);
    this.addHair(headGroup);
    this.addAccessory(headGroup);

    return headGroup;
  }

  private addFace(headGroup: THREE.Group): void {
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
    const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    [-0.08, 0.08].forEach((x) => {
      const eyeWhite = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), eyeWhiteMat);
      eyeWhite.position.set(x, 0.04, 0.22);
      eyeWhite.scale.z = 0.5;
      headGroup.add(eyeWhite);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 12), eyeMat);
      pupil.position.set(x, 0.04, 0.26);
      headGroup.add(pupil);
    });

    const browMat = new THREE.MeshBasicMaterial({ color: this.mii.hairColor });
    [-0.08, 0.08].forEach((x, i) => {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, 0.02), browMat);
      brow.position.set(x, 0.11, 0.24);
      brow.rotation.z = i === 0 ? 0.1 : -0.1;
      headGroup.add(brow);
    });

    this.addMouth(headGroup);
  }

  private addMouth(headGroup: THREE.Group): void {
    const mouthMat = new THREE.MeshBasicMaterial({ color: 0x8b4513 });
    let mouthGeo: THREE.BufferGeometry;
    let rotationX = 0;
    const scale = new THREE.Vector3(1, 1, 1);

    switch (this.mii.expression) {
      case 'happy':
        mouthGeo = new THREE.TorusGeometry(0.04, 0.012, 8, 12, Math.PI);
        rotationX = Math.PI;
        break;
      case 'focused':
        mouthGeo = new THREE.BoxGeometry(0.06, 0.015, 0.02);
        break;
      case 'chill':
        mouthGeo = new THREE.TorusGeometry(0.04, 0.012, 8, 12, Math.PI);
        rotationX = Math.PI;
        scale.set(0.7, 0.5, 1);
        break;
      case 'alert':
        mouthGeo = new THREE.CircleGeometry(0.03, 12);
        break;
      default:
        mouthGeo = new THREE.TorusGeometry(0.04, 0.012, 8, 12, Math.PI);
        rotationX = Math.PI;
    }

    const mouth = new THREE.Mesh(mouthGeo, mouthMat);
    mouth.position.set(0, -0.08, 0.24);
    mouth.rotation.x = rotationX;
    mouth.scale.copy(scale);
    mouth.name = 'mouth';

    headGroup.add(mouth);
  }

  private addHair(headGroup: THREE.Group): void {
    if (this.mii.hairStyle === 'bald') return;

    const hairMat = new THREE.MeshStandardMaterial({ color: this.mii.hairColor, roughness: 0.8 });

    switch (this.mii.hairStyle) {
      case 'short': {
        const hair = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 24, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
        hair.position.y = 0.04;
        headGroup.add(hair);
        break;
      }
      case 'spiky': {
        for (let i = 0; i < 8; i++) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 6), hairMat);
          const angle = (i / 8) * Math.PI * 2;
          spike.position.set(Math.cos(angle) * 0.2, 0.22, Math.sin(angle) * 0.2);
          spike.rotation.x = -Math.cos(angle) * 0.4;
          spike.rotation.z = Math.sin(angle) * 0.4;
          headGroup.add(spike);
        }
        const topSpike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 6), hairMat);
        topSpike.position.y = 0.32;
        headGroup.add(topSpike);
        break;
      }
      case 'bob': {
        const bob = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 24), hairMat);
        bob.position.y = 0;
        bob.scale.set(1, 0.9, 1);
        headGroup.add(bob);
        const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.1), hairMat);
        fringe.position.set(0, 0.18, 0.22);
        headGroup.add(fringe);
        break;
      }
      case 'ponytail': {
        const base = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 24, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
        base.position.y = 0.02;
        headGroup.add(base);
        const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.3, 8, 12), hairMat);
        tail.position.set(0, 0.1, -0.28);
        tail.rotation.x = 0.6;
        headGroup.add(tail);
        break;
      }
    }
  }

  private addAccessory(headGroup: THREE.Group): void {
    switch (this.mii.accessory) {
      case 'glasses': {
        const frameMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.3 });
        const lensMat = new THREE.MeshStandardMaterial({ color: 0x87ceeb, transparent: true, opacity: 0.3 });
        [-0.09, 0.09].forEach((x) => {
          const lens = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), lensMat);
          lens.position.set(x, 0.04, 0.28);
          headGroup.add(lens);
          const frame = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.01, 8, 24), frameMat);
          frame.position.set(x, 0.04, 0.28);
          headGroup.add(frame);
        });
        const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.015, 0.015), frameMat);
        bridge.position.set(0, 0.04, 0.28);
        headGroup.add(bridge);
        break;
      }
      case 'cap': {
        const capMat = new THREE.MeshStandardMaterial({ color: 0x2563eb });
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 24, 0, Math.PI * 2, 0, Math.PI * 0.45), capMat);
        cap.position.y = 0.08;
        headGroup.add(cap);
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 24, 1, false, -Math.PI * 0.4, Math.PI * 0.8), capMat);
        brim.position.set(0, 0.1, 0.15);
        brim.rotation.x = -0.3;
        headGroup.add(brim);
        break;
      }
      case 'headset': {
        const hsMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.02, 8, 24, Math.PI), hsMat);
        band.position.y = 0.15;
        band.rotation.z = Math.PI / 2;
        headGroup.add(band);
        [-0.3, 0.3].forEach((x) => {
          const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 16), hsMat);
          ear.position.set(x, 0, 0);
          ear.rotation.z = Math.PI / 2;
          headGroup.add(ear);
        });
        const mic = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.12, 4, 8), hsMat);
        mic.position.set(-0.2, -0.12, 0.15);
        mic.rotation.z = -0.3;
        headGroup.add(mic);
        break;
      }
      case 'crown': {
        const crownMat = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.8, roughness: 0.2 });
        const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.1, 24), crownMat);
        crownBase.position.y = 0.3;
        headGroup.add(crownBase);
        for (let i = 0; i < 5; i++) {
          const point = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 6), crownMat);
          const angle = (i / 5) * Math.PI * 2;
          point.position.set(Math.cos(angle) * 0.2, 0.4, Math.sin(angle) * 0.2);
          headGroup.add(point);
        }
        break;
      }
    }
  }

  private createBody(): THREE.Mesh {
    const bodyMat = new THREE.MeshStandardMaterial({ color: this.mii.shirtColor, roughness: 0.5 });
    const bodyGeo = new THREE.CapsuleGeometry(0.22, 0.4, 12, 16);
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = 0.55;
    return body;
  }

  private createArm(xOffset: number): THREE.Group {
    const armGroup = new THREE.Group();
    armGroup.position.set(xOffset, 0.7, 0);

    const armMat = new THREE.MeshStandardMaterial({ color: this.mii.shirtColor, roughness: 0.5 });
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.2, 8, 12), armMat);
    arm.position.y = -0.15;
    armGroup.add(arm);

    const handMat = new THREE.MeshStandardMaterial({ color: this.mii.skinColor, roughness: 0.6 });
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 12), handMat);
    hand.position.y = -0.32;
    armGroup.add(hand);

    return armGroup;
  }

  private createLeg(xOffset: number): THREE.Mesh {
    const legMat = new THREE.MeshStandardMaterial({ color: 0x2a2d38, roughness: 0.6 });
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.15, 8, 12), legMat);
    leg.position.set(xOffset, 0.12, 0);
    return leg;
  }

  private createStatusRing(): THREE.Mesh {
    const ringGeo = new THREE.RingGeometry(0.35, 0.42, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: STATUS_COLORS[this.agent.status],
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    return ring;
  }

  private createNameSprite(): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = 'rgba(30, 32, 42, 0.9)';
    ctx.beginPath();
    ctx.roundRect(0, 0, canvas.width, canvas.height, 12);
    ctx.fill();

    const statusColor = {
      active: '#22c55e',
      idle: '#3b82f6',
      blocked: '#ef4444',
      offline: '#6b7280',
      archived: '#4b5563',
    }[this.agent.status] || '#6b7280';

    ctx.fillStyle = statusColor;
    ctx.shadowColor = statusColor;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(24, 32, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#e8e8f0';
    ctx.font = 'bold 28px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.agent.label, 44, 32);

    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(material);
    sprite.position.y = 1.6;
    sprite.scale.set(1.5, 0.375, 1);
    return sprite;
  }

  setAnimationState(state: MiiAnimationState): void {
    this.animState = state === 'archived' ? 'offline' : state;
    if (state === 'landing') {
      this.landingTime = 0;
    }
  }

  startGrab(): void {
    this.setAnimationState('grabbed');
  }

  drop(): void {
    this.setAnimationState('landing');
  }

  animate(time: number, dt: number): void {
    switch (this.animState) {
      case 'active':
        this.animateActive(time);
        break;
      case 'idle':
        this.animateIdle(time);
        break;
      case 'blocked':
        this.animateBlocked(time);
        break;
      case 'grabbed':
        this.animateGrabbed(time);
        break;
      case 'landing':
        this.animateLanding(dt);
        break;
      default:
        this.animateIdle(time);
    }

    this.nameSprite.quaternion.copy(this.quaternion).invert();
  }

  private animateActive(time: number): void {
    this.head.rotation.y = Math.sin(time * 2) * 0.1;
    this.head.position.y = 1.1 + Math.sin(time * 4) * 0.02;

    this.leftArm.rotation.x = Math.sin(time * 8) * 0.3;
    this.rightArm.rotation.x = Math.sin(time * 8 + Math.PI) * 0.3;
  }

  private animateIdle(time: number): void {
    const breath = Math.sin(time * 1.5) * 0.015;
    this.body.scale.y = 1 + breath;
    this.head.position.y = 1.1 + breath * 2;
  }

  private animateBlocked(time: number): void {
    const hop = Math.abs(Math.sin(time * 12)) * 0.05;
    this.position.y = hop;
    this.head.rotation.z = Math.sin(time * 6) * 0.15;
  }

  private animateGrabbed(time: number): void {
    this.leftLeg.rotation.x = Math.sin(time * 15) * 0.8;
    this.rightLeg.rotation.x = Math.sin(time * 15 + Math.PI) * 0.8;

    this.leftArm.rotation.z = Math.sin(time * 10) * 0.6 - 0.8;
    this.rightArm.rotation.z = Math.sin(time * 10 + Math.PI) * 0.6 + 0.8;
    this.leftArm.rotation.x = Math.sin(time * 8) * 0.4;
    this.rightArm.rotation.x = Math.sin(time * 8 + 1) * 0.4;

    this.head.rotation.z = Math.sin(time * 5) * 0.2;
    this.head.rotation.x = Math.sin(time * 3) * 0.1;
  }

  private animateLanding(dt: number): void {
    this.landingTime += dt;
    const t = Math.min(this.landingTime / 0.3, 1);
    const bounce = Math.sin(t * Math.PI) * 0.15;

    this.scale.y = 1 - bounce * 0.3;
    this.scale.x = 1 + bounce * 0.15;
    this.scale.z = 1 + bounce * 0.15;

    this.leftLeg.rotation.x = 0;
    this.rightLeg.rotation.x = 0;
    this.leftArm.rotation.z = 0;
    this.rightArm.rotation.z = 0;
    this.leftArm.rotation.x = 0;
    this.rightArm.rotation.x = 0;
    this.head.rotation.z = 0;
    this.head.rotation.x = 0;

    if (t >= 1) {
      this.scale.set(1, 1, 1);
      this.setAnimationState(this.agent.status);
    }
  }

  updateAgent(agent: BotAgent): void {
    this.agent = agent;
    if (this.animState !== 'grabbed' && this.animState !== 'landing') {
      this.setAnimationState(agent.status === 'archived' ? 'archived' : agent.status);
    }

    const statusColor = STATUS_COLORS[agent.status] ?? STATUS_COLORS.offline;
    (this.statusRing.material as THREE.MeshBasicMaterial).color.setHex(statusColor);

    this.updateNameSprite();
    this.applyArchivedLook(agent.status === 'archived');

    const nextMii = agent.mii;
    if (
      nextMii &&
      (nextMii.skinColor !== this.mii.skinColor ||
        nextMii.shirtColor !== this.mii.shirtColor ||
        nextMii.hairStyle !== this.mii.hairStyle ||
        nextMii.hairColor !== this.mii.hairColor ||
        nextMii.accessory !== this.mii.accessory ||
        nextMii.expression !== this.mii.expression)
    ) {
      this.updateAppearance(nextMii);
    }
  }

  private updateNameSprite(): void {
    const oldTexture = (this.nameSprite.material as THREE.SpriteMaterial).map;
    oldTexture?.dispose();

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = 'rgba(30, 32, 42, 0.9)';
    ctx.beginPath();
    ctx.roundRect(0, 0, canvas.width, canvas.height, 12);
    ctx.fill();

    const statusColor = {
      active: '#22c55e',
      idle: '#3b82f6',
      blocked: '#ef4444',
      offline: '#6b7280',
      archived: '#4b5563',
    }[this.agent.status] || '#6b7280';

    ctx.fillStyle = statusColor;
    ctx.shadowColor = statusColor;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(24, 32, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#e8e8f0';
    ctx.font = 'bold 28px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.agent.label, 44, 32);

    const texture = new THREE.CanvasTexture(canvas);
    (this.nameSprite.material as THREE.SpriteMaterial).map = texture;
  }

  updateAppearance(mii: MiiAppearance): void {
    this.mii = mii;
    this.rebuildAvatar();
  }

  private rebuildAvatar(): void {
    this.remove(this.head);
    this.remove(this.body);
    this.remove(this.leftArm);
    this.remove(this.rightArm);

    this.head = this.createHead();
    this.body = this.createBody();
    this.leftArm = this.createArm(-0.35);
    this.rightArm = this.createArm(0.35);

    this.add(this.head);
    this.add(this.body);
    this.add(this.leftArm);
    this.add(this.rightArm);
  }

  dispose(): void {
    this.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material.dispose();
        }
      } else if (child instanceof THREE.Sprite) {
        (child.material as THREE.SpriteMaterial).map?.dispose();
        child.material.dispose();
      }
    });
  }
}
