import * as THREE from 'three';
import {
  WALK_EYE_HEIGHT,
  applyStickDeadzone,
  stepWalk,
  type Aabb,
  type WalkState,
} from '@/walk/motion';
import { moveFromKeys } from '@/walk/input';
import { insideAny } from '@/walk/rooms';

const LOOK_SENSITIVITY = 0.0022;
const TOUCH_LOOK = 0.0045;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export class WalkControls {
  enabled = false;
  onUserInput: (() => void) | null = null;
  onInteract: (() => void) | null = null;
  /** Camera bob stays off unless a later pass turns it on. */
  bob = false;

  private readonly camera: THREE.PerspectiveCamera;
  private xrPresenting = false;
  private readonly domElement: HTMLElement;
  private readonly keys = new Set<string>();
  private colliders: Aabb[] = [];
  private floors: Aabb[] = [];
  private state: WalkState = { x: 0, z: 7.2, vx: 0, vz: 0, yaw: 0, pitch: 0 };
  private stick = { x: 0, y: 0 };
  private gamepad = { forward: 0, strafe: 0, lookX: 0, lookY: 0 };
  private lookPad: { id: number; x: number; y: number } | null = null;
  private stickPad: { id: number; originX: number; originY: number } | null = null;
  private readonly joystick: HTMLElement;
  private readonly knob: HTMLElement;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement, ui: HTMLElement) {
    this.camera = camera;
    this.domElement = domElement;
    this.joystick = document.createElement('div');
    this.joystick.className = 'walk-joystick hidden';
    this.joystick.innerHTML = '<div class="walk-knob"></div>';
    this.knob = this.joystick.querySelector('.walk-knob') as HTMLElement;
    ui.appendChild(this.joystick);

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('mousemove', this.handleMouseMove);
    this.domElement.addEventListener('click', this.handleClick);
    this.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  setColliders(colliders: Aabb[]): void {
    this.colliders = colliders;
  }

  setFloors(floors: Aabb[]): void {
    this.floors = floors;
  }

  pose(): { x: number; z: number; yaw: number } {
    return { x: this.state.x, z: this.state.z, yaw: this.state.yaw };
  }

  setXrPresenting(presenting: boolean): void {
    this.xrPresenting = presenting;
    if (!presenting) this.applyCamera();
  }

  addYaw(delta: number): void {
    this.state.yaw += delta;
    this.applyCamera();
  }

  teleport(x: number, z: number): void {
    if (this.floors.length > 0 && !insideAny(x, z, this.floors, 0.05)) return;
    this.state.x = x;
    this.state.z = z;
    this.state.vx = 0;
    this.state.vz = 0;
    this.applyCamera();
  }

  enter(x = 0, z = 7.2, yaw = 0): void {
    this.state = { x, z, vx: 0, vz: 0, yaw, pitch: 0 };
    this.applyCamera();
    this.joystick.classList.toggle('hidden', !this.isTouchPreferred());
  }

  leave(): void {
    this.keys.clear();
    this.stick = { x: 0, y: 0 };
    this.joystick.classList.add('hidden');
    if (document.pointerLockElement === this.domElement) document.exitPointerLock();
  }

  applyGamepad(moveX: number, moveY: number, lookX: number, lookY: number, dt: number): void {
    if (!this.enabled) return;
    const move = applyStickDeadzone(moveX, moveY);
    const look = applyStickDeadzone(lookX, lookY);
    this.gamepad = {
      forward: -move.y,
      strafe: move.x,
      lookX: look.x * 1.8 * dt,
      lookY: look.y * 1.4 * dt,
    };
    if (move.x || move.y || look.x || look.y) this.onUserInput?.();
  }

  update(dt: number): void {
    if (!this.enabled) return;
    const keys = moveFromKeys(this.keys);
    let forward = keys.forward;
    let strafe = keys.strafe;
    forward += -this.stick.y + this.gamepad.forward;
    strafe += this.stick.x + this.gamepad.strafe;
    let lookX = this.gamepad.lookX;
    let lookY = this.gamepad.lookY;
    if (this.keys.has('ArrowLeft')) lookX -= 1.8 * dt;
    if (this.keys.has('ArrowRight')) lookX += 1.8 * dt;
    if (this.keys.has('ArrowUp')) lookY -= 1.2 * dt;
    if (this.keys.has('ArrowDown')) lookY += 1.2 * dt;
    this.gamepad.lookX = 0;
    this.gamepad.lookY = 0;
    this.advance(forward, strafe, lookX, lookY, dt);
  }

  private advance(forward: number, strafe: number, lookX: number, lookY: number, dt: number): void {
    const length = Math.hypot(forward, strafe);
    const scale = length > 1 ? 1 / length : 1;
    const previous = this.state;
    const next = stepWalk(
      this.state,
      { forward: forward * scale, strafe: strafe * scale, lookX, lookY },
      dt,
      this.colliders
    );
    if (this.floors.length > 0 && !insideAny(next.x, next.z, this.floors, 0.05)) {
      this.state = { ...next, x: previous.x, z: previous.z, vx: 0, vz: 0 };
    } else {
      this.state = next;
    }
    this.applyCamera();
  }

  private applyCamera(): void {
    if (this.xrPresenting) return;
    const bob = this.bob ? Math.sin(performance.now() * 0.012) * 0.035 : 0;
    this.camera.position.set(this.state.x, WALK_EYE_HEIGHT + bob, this.state.z);
    this.camera.rotation.set(this.state.pitch, this.state.yaw, 0, 'YXZ');
  }

  private isTouchPreferred(): boolean {
    return window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 720;
  }

  private handleClick = (): void => {
    if (!this.enabled || this.isTouchPreferred()) return;
    this.domElement.requestPointerLock?.();
  };

  private handleMouseMove = (event: MouseEvent): void => {
    if (!this.enabled || document.pointerLockElement !== this.domElement) return;
    this.onUserInput?.();
    this.advance(0, 0, event.movementX * LOOK_SENSITIVITY, event.movementY * LOOK_SENSITIVITY, 0);
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabled || isTypingTarget(event.target)) return;
    if (event.code === 'KeyE') {
      event.preventDefault();
      this.onInteract?.();
      return;
    }
    if (event.code.startsWith('Arrow')) event.preventDefault();
    this.keys.add(event.code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.stick = { x: 0, y: 0 };
  };

  private handlePointerDown = (event: PointerEvent): void => {
    if (!this.enabled || event.pointerType === 'mouse') return;
    const rect = this.domElement.getBoundingClientRect();
    const localX = event.clientX - rect.left;
    if (localX < rect.width * 0.45) {
      this.stickPad = { id: event.pointerId, originX: event.clientX, originY: event.clientY };
      this.joystick.classList.remove('hidden');
      this.moveKnob(0, 0);
    } else {
      this.lookPad = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }
  };

  private handlePointerMove = (event: PointerEvent): void => {
    if (!this.enabled) return;
    if (this.stickPad && event.pointerId === this.stickPad.id) {
      const dx = event.clientX - this.stickPad.originX;
      const dy = event.clientY - this.stickPad.originY;
      const stick = applyStickDeadzone(dx / 46, dy / 46, 0.12);
      this.stick = stick;
      this.moveKnob(stick.x, stick.y);
      this.onUserInput?.();
    }
    if (this.lookPad && event.pointerId === this.lookPad.id) {
      const dx = event.clientX - this.lookPad.x;
      const dy = event.clientY - this.lookPad.y;
      this.lookPad = { id: event.pointerId, x: event.clientX, y: event.clientY };
      this.onUserInput?.();
      this.advance(0, 0, dx * TOUCH_LOOK, dy * TOUCH_LOOK, 0);
    }
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (this.stickPad && event.pointerId === this.stickPad.id) {
      this.stickPad = null;
      this.stick = { x: 0, y: 0 };
      this.moveKnob(0, 0);
    }
    if (this.lookPad && event.pointerId === this.lookPad.id) this.lookPad = null;
  };

  private moveKnob(x: number, y: number): void {
    this.knob.style.transform = `translate(${x * 28}px, ${y * 28}px)`;
  }
}
