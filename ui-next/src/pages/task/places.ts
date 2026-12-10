// What is drawn on a picture, as the host takes it (frame D1.3; plan mU, tasks B2a and B2b):
// a box, a stroke or a line becomes the shape of a location, and a click or a drag becomes
// segment's point or box. Carried from ui/src/form.ts (plan m5, task W1). Task B2b adds the
// drawing: which tools a task offers and the field each draws into, and a box past the
// picture's edge cut to it (O1-76).
import type { DrawnShape, TaskField } from "../../api/types";

/** What a person drew, in the picture's pixels. */
export type Mark =
  | { kind: "box"; x: number; y: number; w: number; h: number }
  | { kind: "stroke"; points: Array<[number, number]>; width: number }
  | { kind: "point"; x: number; y: number };

/** The most points the host takes in a stroke or a line, and in a polygon. */
export const PATH_POINTS = 512;
export const POLYGON_POINTS = 64;

type P = [number, number];

/** A shape drawn on the canvas as the host takes it, for a location of one of these tools. */
export function shapeOf(mark: Mark, draw: ReadonlyArray<string> | null | undefined): DrawnShape | null {
  const tools = draw ?? [];
  if (mark.kind === "box" && (tools.includes("box") || tools.includes("polygon"))) {
    if (tools.includes("box")) return { kind: "box", left: mark.x, top: mark.y, right: mark.x + mark.w, bottom: mark.y + mark.h };
    const corners: P[] = [
      [mark.x, mark.y],
      [mark.x + mark.w, mark.y],
      [mark.x + mark.w, mark.y + mark.h],
      [mark.x, mark.y + mark.h],
    ];
    return { kind: "polygon", points: thinned(corners, POLYGON_POINTS) };
  }
  if (mark.kind === "stroke") {
    const points = thinned(mark.points, PATH_POINTS);
    if (tools.includes("stroke")) return { kind: "stroke", points, radius: Math.max(1, mark.width / 2) };
    if (tools.includes("line")) return { kind: "line", points, width: mark.width };
  }
  return null;
}

/** How far `p` is from the segment `a`–`b`. */
function off(p: P, a: P, b: P): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Ramer–Douglas–Peucker: the points that keep the path within `epsilon` of itself. */
function simplified(points: P[], epsilon: number): P[] {
  if (points.length < 3) return points.slice();
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [from, to] = stack.pop()!;
    let far = -1;
    let most = epsilon;
    for (let at = from + 1; at < to; at += 1) {
      const distance = off(points[at]!, points[from]!, points[to]!);
      if (distance > most) {
        most = distance;
        far = at;
      }
    }
    if (far >= 0) {
      keep[far] = true;
      stack.push([from, far], [far, to]);
    }
  }
  return points.filter((_, at) => keep[at]);
}

/**
 * A drawn path with at most `most` points, its first and last kept: points closer than a
 * pixel to the last kept are dropped, the path is simplified to within half a pixel, and
 * what is still too many is taken evenly. A hand drawing a long stroke makes thousands.
 */
export function thinned(points: P[], most: number): P[] {
  if (points.length <= 2) return points.slice();
  const spaced: P[] = [points[0]!];
  for (const point of points.slice(1, -1)) {
    const last = spaced[spaced.length - 1]!;
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) >= 1) spaced.push(point);
  }
  spaced.push(points[points.length - 1]!);
  let kept = simplified(spaced, 0.5);
  if (kept.length > most) {
    const step = (kept.length - 1) / (most - 1);
    kept = Array.from({ length: most }, (_, at) => kept[Math.round(at * step)]!);
  }
  return kept;
}

/** Segment's query from a click or a drag: its kind and its words. */
export function segmentQuery(mark: Mark): { kind: "point" | "box"; query: string } | null {
  if (mark.kind === "point") return { kind: "point", query: `${mark.x} ${mark.y}` };
  if (mark.kind === "box") return { kind: "box", query: `${mark.x} ${mark.y} ${mark.x + mark.w} ${mark.y + mark.h}` };
  return null;
}

/** A tool of the canvas, as the palette names it (components/DrawnInputs.tsx). */
export type PlaceTool = "box" | "brush" | "line" | "point";

/** Which field a tool draws into: a location's, or segment's query (a click or a drag). */
export interface ToolOf {
  tool: PlaceTool;
  field: TaskField;
}

/** The tools a task's fields offer, each with the field it draws into, in the palette's order. */
export function toolsOf(fields: TaskField[]): ToolOf[] {
  const tools: ToolOf[] = [];
  const add = (tool: PlaceTool, field: TaskField) => {
    if (!tools.some((one) => one.tool === tool)) tools.push({ tool, field });
  };
  for (const field of fields) {
    if (field.canvas === "point_or_box") {
      add("point", field);
      add("box", field);
      continue;
    }
    if (field.kind !== "artifact" || field.artifact !== "location") continue;
    const draw = field.draw ?? [];
    if (draw.includes("box") || draw.includes("polygon")) add("box", field);
    if (draw.includes("stroke")) add("brush", field);
    if (draw.includes("line")) add("line", field);
  }
  const order: PlaceTool[] = ["box", "brush", "line", "point"];
  return tools.sort((a, b) => order.indexOf(a.tool) - order.indexOf(b.tool));
}

/** A box as drawn, its corners in any order, cut to the picture; and whether it was cut. */
export function clipped(mark: Mark & { kind: "box" }, width: number, height: number): { mark: Mark & { kind: "box" }; cut: boolean } {
  const [x0, x1] = [Math.min(mark.x, mark.x + mark.w), Math.max(mark.x, mark.x + mark.w)];
  const [y0, y1] = [Math.min(mark.y, mark.y + mark.h), Math.max(mark.y, mark.y + mark.h)];
  const left = Math.max(0, Math.min(width, Math.round(x0)));
  const top = Math.max(0, Math.min(height, Math.round(y0)));
  const right = Math.max(0, Math.min(width, Math.round(x1)));
  const bottom = Math.max(0, Math.min(height, Math.round(y1)));
  const cut = x0 < 0 || y0 < 0 || x1 > width || y1 > height;
  return { mark: { kind: "box", x: left, y: top, w: right - left, h: bottom - top }, cut };
}

/** The width a brush or a line is drawn with on a picture of this size: a hundredth of its longer side. */
export function brushWidth(width: number, height: number): number {
  return Math.max(2, Math.round(Math.max(width, height) / 100));
}
