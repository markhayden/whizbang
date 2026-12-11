// What every family's result shares (plan mU, task B4a): the family an action is of (the
// spec's family list), and an answer: its one sentence, its facts for the right panel, its
// main button, what the viewer shows and its layer key. Each family's answer is made from
// the run's record, and a place's from its location as the host serves it: every number it
// quotes is one the plan's settled table names ("The counts each family's answer quotes"),
// none worked out from pixels.
import type { Artifact, RunRecordView } from "../api/resume";
import type { BadgeKind } from "../components/Badge";
import { COPY } from "../copy/glossary";
import type { Shows } from "../pages/result/views";

export type Family = "places" | "making" | "shaping" | "finding" | "painting" | "measuring" | "bands" | "geometry" | "checking" | "edit" | "other";

const FAMILIES: Record<Exclude<Family, "other">, readonly string[]> = {
  places: ["rect", "stroke", "line"],
  making: ["rasterize", "mask_rect", "protect", "invert", "subtract", "select", "tighten"],
  shaping: ["grow", "shrink", "close", "plug", "feather"],
  finding: ["segment", "labels"],
  painting: ["fill", "paste", "apply", "render"],
  measuring: ["measure", "edge_similarity", "change_map", "details", "inspect", "align"],
  bands: ["fan", "profile", "ramp"],
  geometry: ["cut", "put", "window", "unwindow", "carry", "view", "resize"],
  checking: ["check", "source-fidelity", "reference-consistency", "reality-checks", "brief-compliance", "product-fidelity"],
  edit: ["remove", "remove_prompt", "repair_area", "repair", "seam", "remove_checked"],
};

export function familyOf(action: string | null | undefined): Family {
  for (const [family, actions] of Object.entries(FAMILIES)) if (action && actions.includes(action)) return family as Family;
  return "other";
}

/** One fact of the right panel: its name and its value, in words. */
export interface Fact {
  label: string;
  value: string;
  /** Said in brass: a weak or missing result. */
  weak?: boolean;
}

/** What the answer's main button does. */
export type Main =
  | { kind: "save-picture" | "save-cutout"; label: string; of: string }
  | { kind: "save-mask"; label: string; of: string }
  | { kind: "use-it"; label: string }
  | { kind: "pick"; label: string };

/** A thing a finder found, as its row and its chip say it. */
export interface Found {
  /** The mask, its number and name. */
  mask: string;
  number: number;
  name: string;
  /** Its figures: how sure, how much of the picture. */
  figures: string;
  weak?: boolean;
}

/** A class asked of a labeller that made no mask: not found, or not one it knows. */
export interface Missing {
  name: string;
  said: string;
}

/** A layer of the viewer's key. */
export type KeyItem = "box" | "painted" | "before" | "added" | "taken" | "kept-out" | "kept" | "found" | "place" | "numbered" | "showing" | "mask";

export interface Answer {
  family: Family;
  said: string;
  facts: Fact[];
  main: Main | null;
  shows: Shows;
  /** The masks drawn faint beside the one made: what a finder found and select did not keep. */
  faint: string[];
  /** A finder's list, and a labeller's classes that made no mask. */
  found: Found[];
  missing: Missing[];
  /** What the key names, in its order. */
  key: KeyItem[];
  /** The tool's name, for the key's words ("Added by grow"). */
  tool: string;
  /** The views of task B4b's families beside (or in place of) the viewer's own, the first the one it opens on. */
  views?: Pane[];
  /** The view it opens on, when one of `views` and not the viewer's own first. */
  opens?: string;
  /** Its badge, where the outcome's is not the family's (MEASURED, NOT CHECKED, a verdict). */
  badge?: BadgeKind;
}

/**
 * A view of a B4b family (plan mU, task B4b): a picture the run was given or made, or kept
 * as a diagnostic; the measure chart; a band drawn on its canvas; where a part sits on the
 * whole; the seam of a panorama; or a check's places on its picture.
 */
export type Pane = { id: string; label: string; legend?: string } & (
  | { kind: "picture"; of: string }
  | { kind: "mask"; of: string; on: string | null }
  | { kind: "diagnostic"; run: string; name: string }
  | { kind: "chart"; picture: string | null; series: string[]; mask?: string }
  | { kind: "band"; canvas: string; band: string; mask: string | null }
  | { kind: "where"; picture: string; part: Part }
  | { kind: "seam"; before: string; after: string | null }
  | { kind: "places"; picture: string; places: Array<{ box: [number, number, number, number] }> }
  | { kind: "attempts"; pictures: Array<{ id: string; label: string; kept: boolean }> }
);

/** Where a part sits on the whole picture: boxes in its pixels, or a view's look on a panorama. */
export type Part =
  | { kind: "boxes"; boxes: Array<{ left: number; top: number; right: number; bottom: number }> }
  | { kind: "look"; facing: number; tilt: number; field: number }
  /** A crop at its corner, its size the crop's own. */
  | { kind: "crop"; crop: string; left: number; top: number };

/** A record's measurement by its name. */
export function measured(record: RunRecordView, name: string): number | null {
  const found = (record.measurements ?? []).find((one) => one.name === name);
  return found && Number.isFinite(found.value) ? found.value : null;
}

/** A record's argument by its name. */
export function argument(record: RunRecordView, name: string): unknown {
  return record.arguments.find((one) => one.name === name)?.value;
}

/** An argument as a number, when it is one. */
export function numberArgument(record: RunRecordView, name: string): number | null {
  const value = argument(record, name);
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isFinite(number) ? number : null;
}

/** The outputs of one type, but a recipe's `until_` ports. */
export function outputsOf(record: RunRecordView, type: string): Artifact[] {
  return record.outputs.filter((one) => one.type === type && !one.port.startsWith("until_"));
}

export function inputsOf(record: RunRecordView, type: string): Artifact[] {
  return record.inputs.filter((one) => one.type === type);
}

/** The picture a run worked on: its first picture input, or the one its first mask lies on. */
export function pictureOfRecord(record: RunRecordView): string | null {
  return inputsOf(record, "image")[0]?.id ?? record.inputs.find((one) => one.on)?.on ?? record.outputs.find((one) => one.on)?.on ?? null;
}

/**
 * A view of every picture and mask a run made, each labelled by its port and numbered when
 * the port made several (O1-30), but those shown already (`shown`): a mask over the picture it lies on.
 */
export function outputPanes(record: RunRecordView, shown: Array<string | null> = []): Pane[] {
  const made = record.outputs.filter((one) => !one.port.startsWith("until_") && (one.type === "image" || one.type === "mask"));
  const count = new Map<string, number>();
  for (const one of made) count.set(one.port, (count.get(one.port) ?? 0) + 1);
  const at = new Map<string, number>();
  const skip = [...shown];
  return made.flatMap((one, index) => {
    const number = (at.get(one.port) ?? 0) + 1;
    at.set(one.port, number);
    const already = skip.indexOf(one.id);
    if (already >= 0) {
      skip.splice(already, 1);
      return [];
    }
    const label = (count.get(one.port) ?? 0) > 1 ? COPY.result.outputs.numbered(COPY.result.portLabel(one.port), number) : COPY.result.portLabel(one.port);
    return [one.type === "mask" ? { id: `made-${index}`, label, kind: "mask" as const, of: one.id, on: one.on ?? null, legend: COPY.result.outputs.maskKey } : { id: `made-${index}`, label, kind: "picture" as const, of: one.id }];
  });
}
