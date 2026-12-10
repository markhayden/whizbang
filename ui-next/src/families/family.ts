// What every family's result shares (plan mU, task B4a): the family an action is of (the
// spec's family list), and an answer: its one sentence, its facts for the right panel, its
// main button, what the viewer shows and its layer key. Each family's answer is made from
// the run's record, and a place's from its location as the host serves it: every number it
// quotes is one the plan's settled table names ("The counts each family's answer quotes"),
// none worked out from pixels.
import type { Artifact, RunRecordView } from "../api/resume";
import type { Shows } from "../pages/result/views";

export type Family = "places" | "making" | "shaping" | "finding" | "painting" | "edit" | "other";

const FAMILIES: Record<Exclude<Family, "other">, readonly string[]> = {
  places: ["rect", "stroke", "line"],
  making: ["rasterize", "mask_rect", "protect", "invert", "subtract", "select", "tighten"],
  shaping: ["grow", "shrink", "close", "plug", "feather"],
  finding: ["segment", "labels"],
  painting: ["fill", "paste", "apply", "render"],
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
}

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
