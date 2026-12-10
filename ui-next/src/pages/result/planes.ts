// A mask's planes read from the host and its view's layers made into mask images (plan mU,
// task B4a; frame D1.1b): each plane through the client's artifact fetches, at most two at
// once with every other picture of the tab, decoded by the browser, and each layer drawn
// back into a PNG the page holds until the view goes. Planes are read whole, at the mask's own
// size, so the grey picture Save mask writes is the mask's weight pixel for pixel.
import type { Client } from "../../api/client";
import { boundsOfPlane, greyOf, layersOf, planeOf, rgbaOf, type MaskLayers, type Planes } from "./maskview";

export function planePath(mask: string, plane: "core" | "blend" | "protect"): string {
  return `/api/artifacts/${mask}/plane/${plane}`;
}

/** A picture's pixels, as the browser decodes it from an address the page holds. */
async function pixels(src: string): Promise<{ width: number; height: number; data: Uint8ClampedArray }> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("no 2d context");
  context.drawImage(image, 0, 0);
  return { width: canvas.width, height: canvas.height, data: context.getImageData(0, 0, canvas.width, canvas.height).data };
}

/** One mask's three planes. */
export async function readPlanes(client: Client, mask: string, signal: AbortSignal, coreOnly = false): Promise<Planes> {
  const read = async (plane: "core" | "blend" | "protect") => pixels(await client.blobUrl(planePath(mask, plane), signal));
  const core = await read("core");
  const none = () => new Uint8Array(core.width * core.height);
  if (coreOnly) return { width: core.width, height: core.height, core: planeOf(core.data), blend: none(), protect: none() };
  const [blend, protect] = await Promise.all([read("blend"), read("protect")]);
  return { width: core.width, height: core.height, core: planeOf(core.data), blend: planeOf(blend.data), protect: planeOf(protect.data) };
}

/** A PNG of these RGBA pixels, as an address the page holds. */
async function pngOf(width: number, height: number, rgba: Uint8ClampedArray): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no 2d context");
  context.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("the layer could not be drawn");
  return URL.createObjectURL(blob);
}

/** A mask view's layers as mask images, and the mask as a grey picture (what Save mask writes). */
export interface LayerImages {
  width: number;
  height: number;
  mask: string;
  edge: string;
  grey: string;
  layers: Partial<Record<"added" | "taken" | "edge-before" | "kept-out", string>>;
  /** Where the mask is, in its pixels, for a found thing's number. */
  bounds: { left: number; top: number; right: number; bottom: number } | null;
  /** Every address made, to give back when the view goes. */
  made: string[];
}

export async function layerImages(layers: MaskLayers): Promise<LayerImages> {
  const { width, height } = layers;
  const made: string[] = [];
  const png = async (rgba: Uint8ClampedArray<ArrayBuffer>) => {
    const src = await pngOf(width, height, rgba);
    made.push(src);
    return src;
  };
  try {
    const grey = await png(greyOf(layers.mask));
    const out: LayerImages = { width, height, mask: await png(rgbaOf(layers.mask)), edge: await png(rgbaOf(layers.edge)), grey, layers: {}, bounds: boundsOfPlane(layers.mask, width, height), made };
    for (const name of ["added", "taken", "edge-before", "kept-out"] as const) {
      const plane = layers[name];
      if (plane) out.layers[name] = await png(rgbaOf(plane));
    }
    return out;
  } catch (error) {
    // A layer that could not be drawn gives back every address already made for this view.
    made.forEach((src) => URL.revokeObjectURL(src));
    throw error;
  }
}

/** The planes of a mask, and of the mask before it, read and drawn as one view's layers. */
export async function maskImages(client: Client, mask: string, before: string | null, signal: AbortSignal, coreOnly = false): Promise<LayerImages> {
  const now = await readPlanes(client, mask, signal, coreOnly);
  const was = before ? await readPlanes(client, before, signal).catch(() => null) : null;
  return layerImages(layersOf(now, was));
}
