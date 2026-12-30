import { describe, expect, it } from 'vitest';
import {
  applyDeadzone,
  applyStickDeadzone,
  resolveCircleAabb,
  stepVelocity,
  stepWalk,
} from '../src/walk/motion';

describe('walk motion', () => {
  it('zeros stick input inside the deadzone and rescales the rest', () => {
    expect(applyDeadzone(0.1)).toBe(0);
    expect(applyDeadzone(-0.14)).toBe(0);
    expect(applyDeadzone(1)).toBe(1);
    expect(applyStickDeadzone(0.05, 0.05)).toEqual({ x: 0, y: 0 });
    const moved = applyStickDeadzone(0.8, 0);
    expect(moved.x).toBeGreaterThan(0.7);
    expect(moved.y).toBe(0);
  });

  it('accelerates toward the wish direction and slows down with friction', () => {
    const started = stepVelocity(0, 0, 0, -1, 0.05);
    expect(started.vz).toBeLessThan(0);
    expect(Math.abs(started.vz)).toBeLessThan(3.1);

    const coasting = stepVelocity(started.vx, started.vz, 0, 0, 0.05);
    expect(Math.abs(coasting.vz)).toBeLessThan(Math.abs(started.vz));

    let stopped = coasting;
    for (let i = 0; i < 40; i += 1) stopped = stepVelocity(stopped.vx, stopped.vz, 0, 0, 0.05);
    expect(stopped.vx).toBe(0);
    expect(stopped.vz).toBe(0);
  });

  it('pushes a capsule out of a wall and keeps a walker on the deck side', () => {
    const wall = { minX: -0.2, maxX: 0.2, minZ: -1, maxZ: 1 };
    const pushed = resolveCircleAabb(0, 0, 0.32, wall);
    expect(Math.abs(pushed.x)).toBeGreaterThanOrEqual(0.32);

    const next = stepWalk(
      { x: 0.1, z: 0, vx: 1.4, vz: 0, yaw: 0, pitch: 0 },
      { forward: 0, strafe: 1, lookX: 0, lookY: 0 },
      0.05,
      [wall]
    );
    const nearestX = Math.min(wall.maxX, Math.max(wall.minX, next.x));
    const nearestZ = Math.min(wall.maxZ, Math.max(wall.minZ, next.z));
    expect(Math.hypot(next.x - nearestX, next.z - nearestZ)).toBeGreaterThanOrEqual(0.319);
  });
});
