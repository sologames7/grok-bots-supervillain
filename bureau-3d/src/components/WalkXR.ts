import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { insideAny, walkableFloors } from '@/walk/rooms';
import { lot1Enabled } from '@/command/lot1';
import { snapTurnStep, teleportAiming, teleportArc, triggerEdge } from '@/walk/xrInput';
import type { WalkControls } from './WalkControls';

const FLOOR_Y = 0.54;

export class WalkXR {
  button: HTMLButtonElement | null = null;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly walk: WalkControls;
  private readonly rig = new THREE.Group();
  private readonly arc: THREE.Line;
  private readonly reticle: THREE.Mesh;
  private readonly controllers: THREE.XRTargetRaySpace[] = [];
  private walkVisible = false;
  private snapLatched = false;
  private triggerWas = [false, false];
  private aiming = false;
  private landing: { x: number; z: number } | null = null;
  onInteract: (() => void) | null = null;
  onSession: ((active: boolean) => void) | null = null;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, walk: WalkControls) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.walk = walk;
    this.rig.name = 'XrRig';
    this.scene.add(this.rig);
    this.rig.add(camera);

    const arcGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
    this.arc = new THREE.Line(arcGeo, new THREE.LineBasicMaterial({ color: 0x8dffb0 }));
    this.arc.visible = false;
    this.scene.add(this.arc);

    this.reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.24, 20),
      new THREE.MeshBasicMaterial({ color: 0x8dffb0, side: THREE.DoubleSide })
    );
    this.reticle.rotation.x = -Math.PI / 2;
    this.reticle.visible = false;
    this.scene.add(this.reticle);

    for (let i = 0; i < 2; i += 1) {
      const controller = renderer.xr.getController(i);
      this.controllers.push(controller);
      this.rig.add(controller);
    }

    const xr = navigator.xr;
    if (!xr?.isSessionSupported) return;
    void xr.isSessionSupported('immersive-vr').then((supported) => {
      if (!supported) return;
      const button = VRButton.createButton(renderer) as HTMLButtonElement;
      button.id = 'vr-button';
      button.textContent = 'Entrer en VR';
      button.classList.add('vr-button', 'hidden');
      document.getElementById('ui')?.appendChild(button);
      this.button = button;
      this.setWalkVisible(this.walkVisible);
      renderer.xr.addEventListener('sessionstart', () => {
        button.textContent = 'Quitter la VR';
        // The headset pose is local to the rig. Leaving the walk pose on the camera would double it.
        this.camera.position.set(0, 0, 0);
        this.camera.rotation.set(0, 0, 0);
        this.onSession?.(true);
      });
      renderer.xr.addEventListener('sessionend', () => {
        button.textContent = 'Entrer en VR';
        this.resetRig();
        this.onSession?.(false);
      });
    });
  }

  setWalkVisible(visible: boolean): void {
    this.walkVisible = visible;
    this.button?.classList.toggle('hidden', !visible);
  }

  resetRig(): void {
    this.rig.position.set(0, 0, 0);
    this.rig.rotation.set(0, 0, 0);
  }

  syncRig(): void {
    const pose = this.walk.pose();
    this.rig.position.set(pose.x, FLOOR_Y, pose.z);
    this.rig.rotation.set(0, pose.yaw, 0);
  }

  update(): void {
    if (!this.renderer.xr.isPresenting) return;
    this.syncRig();
    const session = this.renderer.xr.getSession();
    if (!session) return;
    const sources = [...session.inputSources];
    const left = sources.find((source) => source.handedness === 'left') ?? sources[0];
    const right = sources.find((source) => source.handedness === 'right') ?? sources[1];

    const leftStick = stickOf(left);
    const rightStick = stickOf(right);
    const snap = snapTurnStep(rightStick.x, this.snapLatched);
    this.snapLatched = snap.latched;
    if (snap.turn) this.walk.addYaw(snap.turn);

    const aiming = teleportAiming(leftStick);
    if (aiming) this.previewTeleport(left);
    else if (this.aiming && this.landing) this.walk.teleport(this.landing.x, this.landing.z);
    if (!aiming) {
      this.arc.visible = false;
      this.reticle.visible = false;
      this.landing = null;
    }
    this.aiming = aiming;

    [left, right].forEach((source, index) => {
      const pressed = Boolean(source?.gamepad?.buttons[0]?.pressed);
      if (triggerEdge(pressed, this.triggerWas[index])) this.onInteract?.();
      this.triggerWas[index] = pressed;
    });
  }

  private previewTeleport(source: XRInputSource | undefined): void {
    const controller = this.controllers[source?.handedness === 'right' ? 1 : 0];
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3(0, 0, -1);
    controller.getWorldPosition(origin);
    controller.getWorldDirection(direction);
    const points = teleportArc(origin, direction, FLOOR_Y);
    this.arc.geometry.setFromPoints(points.map((point) => new THREE.Vector3(point.x, point.y, point.z)));
    const end = points[points.length - 1];
    const allowed = insideAny(end.x, end.z, walkableFloors(lot1Enabled(window.location.search)), 0.05);
    this.landing = allowed ? { x: end.x, z: end.z } : null;
    this.arc.visible = true;
    this.reticle.visible = allowed;
    this.reticle.position.set(end.x, FLOOR_Y + 0.02, end.z);
  }
}

function stickOf(source: XRInputSource | undefined): { x: number; y: number } {
  const axes = source?.gamepad?.axes;
  if (!axes || axes.length < 2) return { x: 0, y: 0 };
  const x = axes.length >= 4 ? axes[2] : axes[0];
  const y = axes.length >= 4 ? axes[3] : axes[1];
  return { x, y };
}
