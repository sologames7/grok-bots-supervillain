import * as THREE from 'three';
import type { CrewMember } from '@/types';

export class HumanFigure extends THREE.Group {
  private member: CrewMember;
  private nameSprite: THREE.Sprite;
  private highlightRing: THREE.Mesh;
  private labelScale = 1;

  constructor(member: CrewMember) {
    super();
    this.member = member;
    this.name = `Crew_${member.id}`;
    this.userData.agentId = member.id;
    this.userData.kind = 'human';

    const skin = new THREE.MeshStandardMaterial({ color: 0xc68642, roughness: 0.7 });
    const cloth = new THREE.MeshStandardMaterial({ color: 0xd4a017, roughness: 0.55 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x3f2a14, roughness: 0.8 });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.42, 3, 8), cloth);
    body.position.y = 0.62;
    this.add(body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), skin);
    head.position.y = 1.08;
    this.add(head);

    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.06, 10), dark);
    hat.position.y = 1.22;
    this.add(hat);

    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.02, 10), dark);
    brim.position.y = 1.18;
    this.add(brim);

    const marker = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.38, 16),
      new THREE.MeshBasicMaterial({ color: 0xf5c542, side: THREE.DoubleSide })
    );
    marker.rotation.x = -Math.PI / 2;
    marker.position.y = 0.02;
    this.add(marker);

    this.highlightRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.54, 20),
      new THREE.MeshBasicMaterial({ color: 0xf5c542, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
    );
    this.highlightRing.rotation.x = -Math.PI / 2;
    this.highlightRing.position.y = 0.04;
    this.highlightRing.visible = false;
    this.add(this.highlightRing);

    this.nameSprite = this.createNameSprite();
    this.add(this.nameSprite);
  }

  updateMember(member: CrewMember): void {
    this.member = member;
    const old = (this.nameSprite.material as THREE.SpriteMaterial).map;
    old?.dispose();
    const next = this.createNameSprite();
    this.remove(this.nameSprite);
    this.nameSprite = next;
    this.add(this.nameSprite);
    this.setLabelScale(this.labelScale);
  }

  private createNameSprite(): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(42, 28, 10, 0.92)';
    ctx.beginPath();
    ctx.roundRect(0, 0, canvas.width, canvas.height, 12);
    ctx.fill();
    ctx.fillStyle = '#f5c542';
    ctx.beginPath();
    ctx.arc(24, 32, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8edd0';
    ctx.font = 'bold 26px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.member.label, 44, 32, 200);
    const texture = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    sprite.position.y = 1.55;
    sprite.scale.set(1.5, 0.375, 1);
    return sprite;
  }

  setLabelScale(scale: number): void {
    this.labelScale = scale;
    this.nameSprite.scale.set(1.5 * scale, 0.375 * scale, 1);
  }

  setHighlighted(highlighted: boolean): void {
    this.highlightRing.visible = highlighted;
  }

  dispose(): void {
    this.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const material = child.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material.dispose();
      }
    });
    const map = (this.nameSprite.material as THREE.SpriteMaterial).map;
    map?.dispose();
    (this.nameSprite.material as THREE.SpriteMaterial).dispose();
  }
}
