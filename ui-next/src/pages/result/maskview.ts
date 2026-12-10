// The mask view's layers, from a mask's three planes (plan mU, task B4a; frame D1.1b; task
// H1's `GET /api/artifacts/{id}/plane/{core|blend|protect}`). A mask's weight is 1 in its
// core, its blend over 255 outside it, and 0 where it is protected. Over the picture: a 30 %
// white veil where it weighs, the white outline traced where the weight crosses 0.5, drawn
// for display only; with a mask before, gold where it now weighs and did not, red where it
// did and no longer does, and the old outline in white; the soft edge a gold glow; what is
// kept out cyan stripes. Each layer is an alpha plane, one byte a pixel, 255 where it holds,
// which the page makes into a mask image. Nothing here is a number an answer quotes.

/** One mask's planes, one byte a pixel, row by row, and its size. */
export interface Planes {
  width: number;
  height: number;
  core: Uint8Array;
  blend: Uint8Array;
  protect: Uint8Array;
}

/** The weight of each pixel, as a byte: 255 in the core, the blend outside it, 0 where protected. */
export function weightOf(planes: Planes): Uint8Array {
  const out = new Uint8Array(planes.width * planes.height);
  for (let i = 0; i < out.length; i += 1) out[i] = planes.protect[i] ? 0 : planes.core[i] ? 255 : (planes.blend[i] ?? 0);
  return out;
}

/** Whether a weight is past the 0.5 boundary. */
const inside = (weight: number) => weight >= 128;

/**
 * The outline at the 0.5 boundary: each pixel inside whose neighbour above, below, left or
 * right is outside, or is past the picture's edge.
 */
export function outlineOf(weight: Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * width + x;
      if (!inside(weight[at]!)) continue;
      const edge = x === 0 || y === 0 || x === width - 1 || y === height - 1 || !inside(weight[at - 1]!) || !inside(weight[at + 1]!) || !inside(weight[at - width]!) || !inside(weight[at + width]!);
      if (edge) out[at] = 255;
    }
  }
  return out;
}

/** What a mask now holds past 0.5 that the mask before did not (gold), and what it lost (red). */
export function changesOf(before: Uint8Array, after: Uint8Array): { added: Uint8Array; taken: Uint8Array } {
  const added = new Uint8Array(after.length);
  const taken = new Uint8Array(after.length);
  for (let i = 0; i < after.length; i += 1) {
    const was = inside(before[i] ?? 0);
    const now = inside(after[i]!);
    if (now && !was) added[i] = 255;
    if (was && !now) taken[i] = 255;
  }
  return { added, taken };
}

/** The soft edge: the blend outside the core, as a glow of its own weight. */
export function softOf(planes: Planes): Uint8Array {
  const out = new Uint8Array(planes.width * planes.height);
  for (let i = 0; i < out.length; i += 1) out[i] = planes.core[i] || planes.protect[i] ? 0 : (planes.blend[i] ?? 0);
  return out;
}

/** Whether a plane holds anything. */
export function holds(plane: Uint8Array | undefined): boolean {
  return !!plane && plane.some((one) => one !== 0);
}

/** The layers of one mask's view, each an alpha plane; the ones it does not draw are missing. */
export interface MaskLayers {
  width: number;
  height: number;
  /** Where the mask weighs: the veil and what is lit under it. */
  mask: Uint8Array;
  /** Its outline at 0.5. */
  edge: Uint8Array;
  added?: Uint8Array;
  taken?: Uint8Array;
  "edge-before"?: Uint8Array;
  "kept-out"?: Uint8Array;
}

/**
 * The layers D1.1b draws for a mask, and for the mask it was made from when there is one
 * of the same size: a new mask is its veil and outline alone; against a mask before, what
 * it added and took away and the old outline; a soft edge as its glow; kept out as stripes.
 */
export function layersOf(now: Planes, before?: Planes | null): MaskLayers {
  const weight = weightOf(now);
  const layers: MaskLayers = { width: now.width, height: now.height, mask: weight, edge: outlineOf(weight, now.width, now.height) };
  const soft = softOf(now);
  if (before && before.width === now.width && before.height === now.height) {
    const was = weightOf(before);
    const { added, taken } = changesOf(was, weight);
    // A soft edge grown where there was none is gold too: what it added, or its soft edge.
    for (let i = 0; i < added.length; i += 1) if (soft[i]! > added[i]! && !inside(was[i]!)) added[i] = soft[i]!;
    if (holds(added)) layers.added = added;
    if (holds(taken)) layers.taken = taken;
    layers["edge-before"] = outlineOf(was, before.width, before.height);
    // What it now keeps out that the mask before did not.
    const kept = new Uint8Array(now.protect.length);
    for (let i = 0; i < kept.length; i += 1) if (now.protect[i] && !before.protect[i]) kept[i] = 255;
    if (holds(kept)) layers["kept-out"] = kept;
  } else {
    if (holds(soft)) layers.added = soft;
    if (holds(now.protect)) layers["kept-out"] = now.protect.slice();
  }
  return layers;
}

/** A plane as the RGBA a mask image needs: white, its alpha the plane. */
export function rgbaOf(plane: Uint8Array): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(plane.length * 4);
  for (let i = 0; i < plane.length; i += 1) {
    out[i * 4] = 255;
    out[i * 4 + 1] = 255;
    out[i * 4 + 2] = 255;
    out[i * 4 + 3] = plane[i]!;
  }
  return out;
}

/** A plane as a grey picture, opaque: white is changed, black left alone, grey blends (Save mask). */
export function greyOf(plane: Uint8Array): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(plane.length * 4);
  for (let i = 0; i < plane.length; i += 1) {
    out[i * 4] = plane[i]!;
    out[i * 4 + 1] = plane[i]!;
    out[i * 4 + 2] = plane[i]!;
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** The first channel of an RGBA picture's pixels: a grey plane as the browser decoded it. */
export function planeOf(rgba: Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < out.length; i += 1) out[i] = rgba[i * 4]!;
  return out;
}

/** The box of the pixels past 0.5, for where a found thing's number is drawn; none when empty. */
export function boundsOfPlane(plane: Uint8Array, width: number, height: number): { left: number; top: number; right: number; bottom: number } | null {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!inside(plane[y * width + x]!)) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return right < 0 ? null : { left, top, right: right + 1, bottom: bottom + 1 };
}
