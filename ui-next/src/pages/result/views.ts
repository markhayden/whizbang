// What the result viewer works out before it draws (plan mU, task B4a; frame 05a): the zoom
// at fit and its steps, the one zoom two pictures share side by side, the swipe's cut, the
// difference of two pictures, and which views a result offers. Nothing here reads the page.

/** The zoom's bounds: a quarter, up to four times, in steps of two. */
export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 4;

export type ZoomAt = "fit" | number;

/** The room the pictures are drawn in, in CSS pixels. */
export interface Room {
  width: number;
  height: number;
}

/** The gap between two pictures side by side. */
export const SIDE_GAP = 2;

/**
 * The largest zoom at which `across` pictures of this size, side by side, fit the room, and
 * never past [`ZOOM_MAX`]: a small picture is enlarged, its pixels kept hard (O1-34, 36).
 */
export function fitZoom(width: number, height: number, room: Room, across = 1): number {
  if (width <= 0 || height <= 0 || room.width <= 0 || room.height <= 0) return 1;
  const each = (room.width - SIDE_GAP * (across - 1)) / across;
  return Math.min(each / width, room.height / height, ZOOM_MAX);
}

/** One step in (1) or out (-1) from a zoom: the next power of two, held to the bounds. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const at = Math.log2(zoom);
  const next = direction > 0 ? Math.floor(at + 1e-9) + 1 : Math.ceil(at - 1e-9) - 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, 2 ** next));
}

/** A picture's size on screen at a zoom: whole pixels, the same for every picture shown. */
export function drawnSize(width: number, height: number, zoom: number): { width: number; height: number } {
  return { width: Math.max(1, Math.floor(width * zoom)), height: Math.max(1, Math.floor(height * zoom)) };
}

/** The zoom a picture is drawn at: fit's for the room, or the one chosen. */
export function zoomOf(at: ZoomAt, width: number, height: number, room: Room, across = 1): number {
  return at === "fit" ? fitZoom(width, height, room, across) : at;
}

/** The swipe's cut of the picture on top: the before, shown left of the handle at `at` percent. */
export function swipeClip(at: number): string {
  const kept = Math.min(100, Math.max(0, at));
  return `inset(0 ${100 - kept}% 0 0)`;
}

/**
 * The difference of two pictures of one size, RGBA, pixel by pixel: the absolute difference
 * of each colour, four times as bright and held to 255, so a small change shows; opaque.
 */
export function differenceOf(a: Uint8ClampedArray, b: Uint8ClampedArray): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(Math.min(a.length, b.length));
  for (let i = 0; i + 3 < out.length; i += 4) {
    out[i] = Math.abs(a[i]! - b[i]!) * 4;
    out[i + 1] = Math.abs(a[i + 1]! - b[i + 1]!) * 4;
    out[i + 2] = Math.abs(a[i + 2]! - b[i + 2]!) * 4;
    out[i + 3] = 255;
  }
  return out;
}

/** A view of the switcher, and the compare modes its one menu holds (05a: "Swipe ▾"). */
export type View = "before" | "after" | "compare" | "mask" | "changes" | "only" | "picture" | "place";
export type Compare = "swipe" | "side" | "difference";
export const COMPARES: Compare[] = ["swipe", "side", "difference"];

/** What the viewer has to show, as the result's family reads it. */
export interface Shows {
  /** The picture the run worked on, and the picture it made. */
  before: string | null;
  after: string | null;
  /** The mask it made, or used, and whether it is drawn against a mask it was given. */
  mask: string | null;
  maskBefore: string | null;
  /** The family's look: a picture made, a mask made or changed, things found, a place. */
  kind: "picture" | "mask" | "found" | "place" | "other";
}

/**
 * The views a result offers, in the switcher's order, and the one it opens on (the families'
 * rules: a picture opens on Swipe, a changed mask on Changes, a new mask and things found on
 * the mask, a place on the whole picture).
 */
export function viewsOf(shows: Shows): { views: View[]; first: View } {
  const { before, after, mask, maskBefore, kind } = shows;
  if (kind === "place") return { views: before ? ["place"] : [], first: "place" };
  if (kind === "mask" || kind === "found") {
    if (!mask) return { views: before ? ["picture"] : [], first: "picture" };
    if (maskBefore) return { views: ["before", "after", "changes", "only"], first: "changes" };
    return { views: [...(before ? (["picture"] as View[]) : []), "mask", "only"], first: "mask" };
  }
  const views: View[] = [];
  if (before) views.push("before");
  if (after) views.push("after");
  if (before && after) views.push("compare");
  if (mask) views.push("mask");
  const first: View = before && after ? "compare" : after ? "after" : mask ? "mask" : "before";
  return { views, first };
}
