// Extra shapes for the Shapes menu. Each is a closed polygon in a 0..1 box; inserted as a closed Excalidraw
// "line", which Excalidraw fills like any other shape.

type Pt = [number, number];

const ring = (n: number, startDeg: number, r = 0.5): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((startDeg + (360 * i) / n) * Math.PI) / 180;
    return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)];
  });

const star = (tips: number): Pt[] => {
  const outer = ring(tips, -90), inner = ring(tips, -90 + 180 / tips, 0.2);
  return outer.flatMap((p, i) => [p, inner[i]]);
};

export const SHAPES: { name: string; pts: Pt[] }[] = [
  { name: "Triangle", pts: [[0.5, 0], [1, 1], [0, 1]] },
  { name: "Right triangle", pts: [[0, 0], [1, 1], [0, 1]] },
  { name: "Rhombus", pts: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]] },
  { name: "Parallelogram", pts: [[0.25, 0], [1, 0], [0.75, 1], [0, 1]] },
  { name: "Trapezoid", pts: [[0.25, 0], [0.75, 0], [1, 1], [0, 1]] },
  { name: "Pentagon", pts: ring(5, -90) },
  { name: "Hexagon", pts: ring(6, 0) },
  { name: "Octagon", pts: ring(8, 22.5) },
  { name: "Star", pts: star(5) },
  { name: "Arrow box", pts: [[0, 0.25], [0.6, 0.25], [0.6, 0], [1, 0.5], [0.6, 1], [0.6, 0.75], [0, 0.75]] },
];

/** Scales a shape to `size` at (left, top) and returns Excalidraw line data: origin + closed relative points. */
export function placeShape(pts: Pt[], left: number, top: number, size: number) {
  const abs = pts.map(([u, v]) => [left + u * size, top + v * size] as Pt);
  const [x, y] = abs[0];
  const points = abs.map(([px, py]) => [px - x, py - y] as Pt);
  return { x, y, points: [...points, [0, 0] as Pt] }; // back to the start = closed, so it fills
}
