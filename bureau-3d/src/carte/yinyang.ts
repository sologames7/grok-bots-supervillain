export interface MapPoint {
  x: number;
  y: number;
}

export const YIN_RADIUS = 6;

export interface YinYangCurves {
  outer: MapPoint[];
  sCurve: MapPoint[];
  dots: MapPoint[];
}

function circlePoint(cx: number, cy: number, radius: number, angle: number): MapPoint {
  return { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
}

function sampleArc(cx: number, cy: number, radius: number, start: number, end: number, steps: number): MapPoint[] {
  const points: MapPoint[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = start + ((end - start) * i) / steps;
    points.push(circlePoint(cx, cy, radius, t));
  }
  return points;
}

/** Classic taijitu: outer circle, the S of two half-circles, and the two dots. */
export function yinYangCurves(radius = YIN_RADIUS, steps = 48): YinYangCurves {
  const half = radius / 2;
  const outer = sampleArc(0, 0, radius, 0, Math.PI * 2, steps);
  const upper = sampleArc(0, half, half, Math.PI / 2, Math.PI / 2 + Math.PI, steps / 2);
  const lower = sampleArc(0, -half, half, Math.PI / 2, Math.PI / 2 - Math.PI, steps / 2);
  return {
    outer,
    sCurve: [...upper, ...lower.slice(1)],
    dots: [
      { x: 0, y: half },
      { x: 0, y: -half },
    ],
  };
}

function distanceToSegment(point: MapPoint, a: MapPoint, b: MapPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  if (length === 0) return Math.hypot(point.x - a.x, point.y - a.y);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length));
  return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
}

export function distanceToPolyline(point: MapPoint, line: MapPoint[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i += 1) {
    best = Math.min(best, distanceToSegment(point, line[i - 1], line[i]));
  }
  return best;
}

export function liesOnYinYang(point: MapPoint, tolerance = 0.08, radius = YIN_RADIUS): boolean {
  const curves = yinYangCurves(radius);
  if (distanceToPolyline(point, curves.outer) <= tolerance) return true;
  if (distanceToPolyline(point, curves.sCurve) <= tolerance) return true;
  return curves.dots.some((dot) => Math.hypot(point.x - dot.x, point.y - dot.y) <= tolerance);
}

/** Eight lieux: two dots, three points on the S, three on the outer circle. */
export function yinYangLieux(radius = YIN_RADIUS): MapPoint[] {
  const curves = yinYangCurves(radius, 64);
  const pick = (line: MapPoint[], index: number) => line[Math.min(line.length - 1, index)];
  return [
    curves.dots[0],
    curves.dots[1],
    pick(curves.sCurve, 8),
    pick(curves.sCurve, 32),
    pick(curves.sCurve, 52),
    circlePoint(0, 0, radius, Math.PI * 0.15),
    circlePoint(0, 0, radius, Math.PI * 0.85),
    circlePoint(0, 0, radius, Math.PI * 1.5),
  ];
}

export function allLit(solved: Iterable<string>, merchantIds: string[]): boolean {
  if (merchantIds.length === 0) return false;
  const done = new Set(solved);
  return merchantIds.every((id) => done.has(id));
}
