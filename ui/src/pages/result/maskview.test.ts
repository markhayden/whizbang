// The mask view's layers from a mask's planes (plan mU, task B4a; frame D1.1b): each state's
// layers, and the outline traced at the 0.5 boundary.
import { describe, expect, it } from "vitest";
import { boundsOfPlane, changesOf, greyOf, layersOf, outlineOf, planeOf, rgbaOf, weightOf, type Planes } from "./maskview";

/** A plane of this size, 255 inside the box [left, top, right, bottom). */
function box(width: number, height: number, [left, top, right, bottom]: [number, number, number, number], value = 255): Uint8Array {
  const plane = new Uint8Array(width * height);
  for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) plane[y * width + x] = value;
  return plane;
}
const none = (width: number, height: number) => new Uint8Array(width * height);
function planes(core: Uint8Array, more: Partial<Pick<Planes, "blend" | "protect">> = {}, width = 8, height = 8): Planes {
  return { width, height, core, blend: more.blend ?? none(width, height), protect: more.protect ?? none(width, height) };
}
/** A plane drawn as rows of # and ., to read in a failure. */
const rows = (plane: Uint8Array, width = 8) => Array.from({ length: plane.length / width }, (_, y) => Array.from(plane.slice(y * width, (y + 1) * width), (v) => (v >= 128 ? "#" : v > 0 ? "+" : ".")).join(""));

describe("the mask view's layers", () => {
  it("weighs the core whole, the blend outside it as it is, and nothing under protect", () => {
    const core = box(4, 1, [0, 0, 2, 1]);
    const blend = Uint8Array.from([0, 0, 100, 30]);
    const protect = Uint8Array.from([0, 255, 0, 0]);
    expect(Array.from(weightOf({ width: 4, height: 1, core, blend, protect }))).toEqual([255, 0, 100, 30]);
  });

  it("traces the outline where the weight crosses 0.5, inside the mask, and at the picture's edge", () => {
    const weight = box(8, 8, [2, 2, 6, 6]);
    expect(rows(outlineOf(weight, 8, 8))).toEqual(["........", "........", "..####..", "..#..#..", "..#..#..", "..####..", "........", "........"]);
    // A soft edge under 0.5 is outside the outline; one at 0.5 is in.
    const soft = box(8, 8, [2, 2, 6, 6], 127);
    expect(outlineOf(soft, 8, 8).every((one) => one === 0)).toBe(true);
    const half = box(8, 8, [0, 0, 8, 8], 128);
    expect(rows(outlineOf(half, 8, 8))[0]).toBe("########");
    expect(rows(outlineOf(half, 8, 8))[3]).toBe("#......#");
  });

  it("draws a new mask as its veil and outline alone: no gold, red or old outline", () => {
    const layers = layersOf(planes(box(8, 8, [2, 2, 6, 6])));
    expect(Object.keys(layers).sort()).toEqual(["edge", "height", "mask", "width"]);
    expect(rows(layers.mask)[3]).toBe("..####..");
  });

  it("draws a grown mask's gold outside the old outline, and a shrunk one's red inside it", () => {
    const small = planes(box(8, 8, [3, 3, 5, 5]));
    const large = planes(box(8, 8, [2, 2, 6, 6]));
    const grown = layersOf(large, small);
    expect(rows(grown.added!)).toEqual(["........", "........", "..####..", "..#..#..", "..#..#..", "..####..", "........", "........"]);
    expect(grown.taken).toBeUndefined();
    expect(rows(grown["edge-before"]!)[3]).toBe("...##...");
    const shrunk = layersOf(small, large);
    expect(rows(shrunk.taken!)[2]).toBe("..####..");
    expect(shrunk.added).toBeUndefined();
    expect(changesOf(large.core, large.core).added.every((one) => one === 0)).toBe(true);
  });

  it("draws a soft edge as a glow of its own weight, and what is kept out as its own layer", () => {
    const core = box(8, 8, [3, 3, 5, 5]);
    const blend = box(8, 8, [2, 2, 6, 6], 90);
    for (let i = 0; i < core.length; i += 1) if (core[i]) blend[i] = 0;
    const soft = layersOf(planes(core, { blend }));
    expect(soft.added![2 * 8 + 2]).toBe(90);
    expect(soft.added![3 * 8 + 3]).toBe(0);
    // Feathered against the mask before: the glow is what it added.
    const feathered = layersOf(planes(core, { blend }), planes(core));
    expect(feathered.added![2 * 8 + 2]).toBe(90);
    expect(feathered.taken).toBeUndefined();
    // Kept out: protect is cyan stripes, and the red is what that took off the mask.
    const before = planes(box(8, 8, [2, 2, 6, 6]));
    const protect = box(8, 8, [4, 0, 8, 8]);
    const kept = layersOf(planes(box(8, 8, [2, 2, 4, 6]), { protect }), before);
    expect(rows(kept["kept-out"]!)[0]).toBe("....####");
    expect(rows(kept.taken!)[3]).toBe("....##..");
    expect(layersOf(planes(box(8, 8, [2, 2, 4, 6]), { protect }))["kept-out"]).toBeDefined();
  });

  it("makes each plane a white mask image, the mask a grey picture, and reads a decoded grey plane back", () => {
    expect(Array.from(rgbaOf(Uint8Array.from([0, 200])))).toEqual([255, 255, 255, 0, 255, 255, 255, 200]);
    expect(Array.from(greyOf(Uint8Array.from([0, 200])))).toEqual([0, 0, 0, 255, 200, 200, 200, 255]);
    expect(Array.from(planeOf(Uint8ClampedArray.from([7, 7, 7, 255, 9, 9, 9, 255])))).toEqual([7, 9]);
    expect(boundsOfPlane(box(8, 8, [2, 3, 6, 5]), 8, 8)).toEqual({ left: 2, top: 3, right: 6, bottom: 5 });
    expect(boundsOfPlane(none(8, 8), 8, 8)).toBeNull();
  });
});
