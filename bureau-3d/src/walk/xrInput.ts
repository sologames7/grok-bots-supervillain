export const SNAP_TURN = Math.PI / 6;
const STICK_ON = 0.65;
const STICK_OFF = 0.35;

export interface XrStick {
  x: number;
  y: number;
}

/** Left stick aims a teleport while it is pushed forward or sideways. */
export function teleportAiming(stick: XrStick, deadzone = 0.25): boolean {
  return Math.hypot(stick.x, stick.y) >= deadzone;
}

/**
 * Right stick snap turn. A flick turns 30 degrees once.
 * The stick must come back before the next turn.
 */
export function snapTurnStep(stickX: number, latched: boolean): { turn: number; latched: boolean } {
  if (latched) {
    if (Math.abs(stickX) <= STICK_OFF) return { turn: 0, latched: false };
    return { turn: 0, latched: true };
  }
  if (stickX >= STICK_ON) return { turn: -SNAP_TURN, latched: true };
  if (stickX <= -STICK_ON) return { turn: SNAP_TURN, latched: true };
  return { turn: 0, latched: false };
}

export function triggerEdge(pressed: boolean, wasPressed: boolean): boolean {
  return pressed && !wasPressed;
}

/** Parabolic arc from the controller to a floor point, for the teleport preview. */
export function teleportArc(
  origin: { x: number; y: number; z: number },
  direction: { x: number; y: number; z: number },
  floorY: number,
  steps = 16
): Array<{ x: number; y: number; z: number }> {
  const length = Math.hypot(direction.x, direction.y, direction.z) || 1;
  const dir = { x: direction.x / length, y: direction.y / length, z: direction.z / length };
  const speed = 6.2;
  const gravity = 9.4;
  const points: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = (i / steps) * 0.85;
    const point = {
      x: origin.x + dir.x * speed * t,
      y: origin.y + dir.y * speed * t - 0.5 * gravity * t * t,
      z: origin.z + dir.z * speed * t,
    };
    points.push(point);
    if (point.y <= floorY && i > 1) break;
  }
  const last = points[points.length - 1];
  last.y = floorY;
  return points;
}
