export const WALK_DEADZONE = 0.15;
export const WALK_ACCEL = 16;
export const WALK_FRICTION = 12;
export const WALK_MAX_SPEED = 3.1;
export const WALK_RADIUS = 0.32;
export const WALK_EYE_HEIGHT = 2.08;

export interface WalkState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: number;
}

export interface WalkInput {
  forward: number;
  strafe: number;
  lookX: number;
  lookY: number;
}

export interface Aabb {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function applyDeadzone(value: number, deadzone = WALK_DEADZONE): number {
  if (!Number.isFinite(value)) return 0;
  const magnitude = Math.abs(value);
  if (magnitude < deadzone) return 0;
  const scaled = (magnitude - deadzone) / (1 - deadzone);
  return Math.sign(value) * Math.min(1, scaled);
}

export function applyStickDeadzone(x: number, y: number, deadzone = WALK_DEADZONE): { x: number; y: number } {
  const magnitude = Math.hypot(x, y);
  if (!Number.isFinite(magnitude) || magnitude < deadzone) return { x: 0, y: 0 };
  const scaled = Math.min(1, (magnitude - deadzone) / (1 - deadzone));
  return { x: (x / magnitude) * scaled, y: (y / magnitude) * scaled };
}

export function stepVelocity(
  vx: number,
  vz: number,
  wishX: number,
  wishZ: number,
  dt: number,
  accel = WALK_ACCEL,
  friction = WALK_FRICTION,
  maxSpeed = WALK_MAX_SPEED
): { vx: number; vz: number } {
  const step = Math.max(0, dt);
  let nextX = vx;
  let nextZ = vz;
  const wishLength = Math.hypot(wishX, wishZ);

  if (wishLength > 0.001) {
    const targetX = (wishX / wishLength) * maxSpeed * Math.min(1, wishLength);
    const targetZ = (wishZ / wishLength) * maxSpeed * Math.min(1, wishLength);
    const blend = 1 - Math.exp(-accel * step);
    nextX += (targetX - nextX) * blend;
    nextZ += (targetZ - nextZ) * blend;
  } else {
    const damp = Math.exp(-friction * step);
    nextX *= damp;
    nextZ *= damp;
    if (Math.hypot(nextX, nextZ) < 0.01) {
      nextX = 0;
      nextZ = 0;
    }
  }

  const speed = Math.hypot(nextX, nextZ);
  if (speed > maxSpeed) {
    nextX = (nextX / speed) * maxSpeed;
    nextZ = (nextZ / speed) * maxSpeed;
  }
  return { vx: nextX, vz: nextZ };
}

export function resolveCircleAabb(x: number, z: number, radius: number, box: Aabb): { x: number; z: number } {
  const nearestX = Math.min(box.maxX, Math.max(box.minX, x));
  const nearestZ = Math.min(box.maxZ, Math.max(box.minZ, z));
  let dx = x - nearestX;
  let dz = z - nearestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) return { x, z };

  if (distSq < 1e-8) {
    const left = x - box.minX;
    const right = box.maxX - x;
    const near = z - box.minZ;
    const far = box.maxZ - z;
    const smallest = Math.min(left, right, near, far);
    if (smallest === left) return { x: box.minX - radius, z };
    if (smallest === right) return { x: box.maxX + radius, z };
    if (smallest === near) return { x, z: box.minZ - radius };
    return { x, z: box.maxZ + radius };
  }

  const dist = Math.sqrt(distSq);
  const push = (radius - dist) / dist;
  return { x: x + dx * push, z: z + dz * push };
}

export function stepWalk(
  state: WalkState,
  input: WalkInput,
  dt: number,
  colliders: Aabb[],
  radius = WALK_RADIUS
): WalkState {
  const step = Math.min(Math.max(dt, 0), 0.05);
  const yaw = state.yaw - input.lookX;
  const pitch = Math.max(-1.2, Math.min(1.2, state.pitch - input.lookY));
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const wishX = sin * -input.forward + cos * input.strafe;
  const wishZ = cos * -input.forward + sin * -input.strafe;
  const velocity = stepVelocity(state.vx, state.vz, wishX, wishZ, step);
  let x = state.x + velocity.vx * step;
  let z = state.z + velocity.vz * step;

  for (let pass = 0; pass < 3; pass += 1) {
    for (const box of colliders) {
      const resolved = resolveCircleAabb(x, z, radius, box);
      x = resolved.x;
      z = resolved.z;
    }
  }

  return { x, z, vx: velocity.vx, vz: velocity.vz, yaw, pitch };
}
