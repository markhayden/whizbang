// carry's crop (O1-59, the form's half; plan mU, task B2b): left and top are never typed. When
// the crop is an output of a run of `view` on the picture, the corner is read from that run,
// as `view` cut it (its box's left and top, as fractions of the picture, snapped to whole
// pixels as `whizbang-squint`'s `view::snap` snaps them); otherwise the person drags the
// crop's outline into place on the whole picture. Either picture changed, the corner is
// asked again.
import { callOfRun, listOutputs } from "../../../api/data";
import type { Client } from "../../../api/client";
import type { TaskField } from "../../../api/types";

/** The fields of a task that lays a crop on its picture: carry's. */
export interface CropFields {
  crop: string;
  image: string;
  left: string;
  top: string;
}

export interface Corner {
  left: number;
  top: number;
}

/** The crop's fields when a task has the four of them, a crop and its picture, left and top. */
export function cropFieldsOf(fields: TaskField[]): CropFields | null {
  const has = (name: string, kinds: string[]) => fields.some((field) => field.name === name && kinds.includes(field.kind));
  return has("crop", ["picture"]) && has("image", ["picture"]) && has("left", ["integer", "number"]) && has("top", ["integer", "number"]) ? { crop: "crop", image: "image", left: "left", top: "top" } : null;
}

/** The corner `view` cut a box at, from its call's left and top fractions of a picture this size. */
export function cornerFromView(args: Record<string, unknown>, size: { width: number; height: number }): Corner | null {
  const { left, top } = args;
  if (typeof left !== "number" || typeof top !== "number" || left < 0 || left > 1 || top < 0 || top > 1) return null;
  if (!(size.width > 0 && size.height > 0)) return null;
  return { left: Math.min(Math.floor(left * size.width), size.width - 1), top: Math.min(Math.floor(top * size.height), size.height - 1) };
}

/** A corner the outline was dragged to, kept so the crop lies inside the picture, in whole pixels. */
export function placedAt(left: number, top: number, crop: { width: number; height: number }, picture: { width: number; height: number }): Corner {
  const fit = (at: number, small: number, large: number) => Math.max(0, Math.min(Math.max(0, large - small), Math.round(at)));
  return { left: fit(left, crop.width, picture.width), top: fit(top, crop.height, picture.height) };
}

/**
 * The corner of the run of `view` that cut this crop from this picture, when the store's
 * history holds one (its newest page of `view`'s runs): none when no such run is found.
 */
export async function cornerOfRun(client: Client, crop: string, image: string, size: { width: number; height: number }): Promise<Corner | null> {
  const page = await listOutputs(client, "image", undefined, "view");
  const run = page.runs.find((one) => (one.outputs ?? []).some((output) => output.id === crop));
  if (!run) return null;
  const call = await callOfRun(client, run.run);
  if (call.arguments.image !== image) return null;
  return cornerFromView(call.arguments, size);
}
