import * as THREE from 'three';

const MOVE_CODES = new Set([
  'KeyW',
  'KeyS',
  'KeyA',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyE',
  'KeyQ',
  'KeyC',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
]);

const PITCH_LIMIT = THREE.MathUtils.degToRad(85);
const LOOK_SENSITIVITY = 0.0024;
const MOVE_SPEED = 8;
const BOOST_MULTIPLIER = 2.1;
const WHEEL_STEP = 0.012;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export class FreeFlyControls {
  readonly camera: THREE.PerspectiveCamera;
  enabled = false;
  onUserInput: (() => void) | null = null;

  private readonly domElement: HTMLElement;
  private readonly keys = new Set<string>();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);

  private looking = false;
  private lastX = 0;
  private lastY = 0;
  private yaw = 0;
  private pitch = 0;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
    this.camera = camera;
    this.domElement = domElement;
    this.syncFromCamera();

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.domElement.addEventListener('wheel', this.handleWheel, { passive: false });
    this.domElement.addEventListener('contextmenu', this.handleContextMenu);
  }

  syncFromCamera(): void {
    this.euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = this.euler.y;
    this.pitch = this.euler.x;
  }

  applyLook(dx: number, dy: number): void {
    if (!this.enabled) return;
    this.yaw -= dx;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy, -PITCH_LIMIT, PITCH_LIMIT);
    this.applyRotation();
  }

  applyMove(moveF: number, moveR: number, moveU: number, dt: number): void {
    if (!this.enabled) return;
    if (moveF === 0 && moveR === 0 && moveU === 0) return;

    const speed = MOVE_SPEED * dt;
    this.camera.getWorldDirection(this.forward);
    this.right.crossVectors(this.forward, this.worldUp);
    if (this.right.lengthSq() < 1e-6) {
      this.right.set(1, 0, 0);
    } else {
      this.right.normalize();
    }

    this.camera.position.addScaledVector(this.forward, moveF * speed);
    this.camera.position.addScaledVector(this.right, moveR * speed);
    this.camera.position.addScaledVector(this.worldUp, moveU * speed);
  }

  update(dt: number): void {
    if (!this.enabled) return;

    const boost = this.keys.has('ControlLeft') || this.keys.has('ControlRight') ? BOOST_MULTIPLIER : 1;
    const speed = MOVE_SPEED * boost * dt;

    this.camera.getWorldDirection(this.forward);
    this.right.crossVectors(this.forward, this.worldUp);
    if (this.right.lengthSq() < 1e-6) {
      this.right.set(1, 0, 0);
    } else {
      this.right.normalize();
    }

    let moveF = 0;
    let moveR = 0;
    let moveU = 0;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveF += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveF -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveR += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveR -= 1;
    if (this.keys.has('KeyE') || this.keys.has('Space')) moveU += 1;
    if (
      this.keys.has('KeyQ') ||
      this.keys.has('KeyC') ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight')
    ) {
      moveU -= 1;
    }

    if (moveF !== 0 || moveR !== 0 || moveU !== 0) {
      this.camera.position.addScaledVector(this.forward, moveF * speed);
      this.camera.position.addScaledVector(this.right, moveR * speed);
      this.camera.position.addScaledVector(this.worldUp, moveU * speed);
    }
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.domElement.removeEventListener('wheel', this.handleWheel);
    this.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.keys.clear();
    this.looking = false;
  }

  private applyRotation(): void {
    this.euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabled) return;
    if (isTypingTarget(document.activeElement) || isTypingTarget(event.target)) return;
    if (!MOVE_CODES.has(event.code)) return;
    event.preventDefault();
    this.keys.add(event.code);
    this.onUserInput?.();
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.looking = false;
  };

  private handlePointerDown = (event: PointerEvent): void => {
    if (!this.enabled || event.button !== 2) return;
    this.onUserInput?.();
    this.looking = true;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.domElement.setPointerCapture(event.pointerId);
  };

  private handlePointerMove = (event: PointerEvent): void => {
    if (!this.enabled || !this.looking) return;
    const dx = event.clientX - this.lastX;
    const dy = event.clientY - this.lastY;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.yaw -= dx * LOOK_SENSITIVITY;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * LOOK_SENSITIVITY, -PITCH_LIMIT, PITCH_LIMIT);
    this.applyRotation();
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (event.button !== 2) return;
    this.looking = false;
    if (this.domElement.hasPointerCapture(event.pointerId)) {
      this.domElement.releasePointerCapture(event.pointerId);
    }
  };

  private handleWheel = (event: WheelEvent): void => {
    if (!this.enabled) return;
    event.preventDefault();
    this.onUserInput?.();
    this.camera.getWorldDirection(this.forward);
    this.camera.position.addScaledVector(this.forward, -event.deltaY * WHEEL_STEP);
  };

  private handleContextMenu = (event: Event): void => {
    event.preventDefault();
  };
}
