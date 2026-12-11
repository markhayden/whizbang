// What the Saved examples page lays out (frame D3b.1; plan mU, task B9b): the groups of its
// side list (every example, each kit's tasks, then the tools by family), the examples a group
// and the filter leave, each card's line, what Open does (open it, ask first about an unrun
// draft of its task, or nothing for a task this build no longer has), and the words for a
// choice that fell back when it opened. Pure, so each is tested alone (examples.test.ts).
import type { Store } from "../../api/drafts";
import { draftOf } from "../../api/drafts";
import type { Example, FellBack } from "../../api/examples";
import type { Hello } from "../../api/types";
import { COPY } from "../../copy/glossary";

/** The tools' families, as the spec names them, in the frame's order. */
export const TOOL_FAMILIES: ReadonlyArray<{ id: string; title: string; actions: readonly string[] }> = [
  { id: "geometry", title: "Geometry and views", actions: ["cut", "put", "window", "unwindow", "carry", "view", "resize"] },
  { id: "measuring", title: "Measuring", actions: ["measure", "edge_similarity", "change_map", "details", "inspect", "align"] },
  { id: "making", title: "Making masks", actions: ["rasterize", "mask_rect", "protect", "invert", "subtract", "select", "tighten"] },
  { id: "shaping", title: "Shaping masks", actions: ["grow", "shrink", "close", "plug", "feather"] },
  { id: "painting", title: "Painting", actions: ["fill", "paste", "apply", "render"] },
  { id: "places", title: "Places", actions: ["rect", "stroke", "line"] },
  { id: "seam", title: "Seam bands", actions: ["fan", "profile", "ramp"] },
  { id: "finding", title: "Finding things", actions: ["segment", "labels"] },
];

/** The family a tool is of, or none. */
export function toolFamily(action: string): (typeof TOOL_FAMILIES)[number] | undefined {
  return TOOL_FAMILIES.find((family) => family.actions.includes(action));
}

/** One entry of the side list: its id (`all`, `kit:<id>`, `tools:<family>`), its words, its count. */
export interface Group {
  id: string;
  label: string;
  count: number;
  /** The tools' families start their own part of the list. */
  tools?: boolean;
}

/** The group an example is in: its kit's tasks when its task is one of a kit's, else its tool's family. */
export function groupOf(example: Pick<Example, "task" | "kit">, hello: Hello | null): string {
  const kit = (hello?.kits ?? []).find((one) => (one.tasks ?? []).some((task) => task.name === example.task));
  if (kit) return `kit:${kit.id}`;
  const family = toolFamily(example.task);
  if (family) return `tools:${family.id}`;
  return example.kit ? `kit:${example.kit}` : "other";
}

/** The side list: every example, then each kit's tasks, then each family of tools. */
export function groupsOf(examples: Example[], hello: Hello | null): Group[] {
  const counts = new Map<string, number>();
  for (const example of examples) {
    const id = groupOf(example, hello);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const kits = (hello?.kits ?? []).map((kit) => ({ id: `kit:${kit.id}`, label: COPY.examples.kitTasks(kit.name ?? kit.id), count: counts.get(`kit:${kit.id}`) ?? 0 }));
  const families = TOOL_FAMILIES.map((family) => ({ id: `tools:${family.id}`, label: family.title, count: counts.get(`tools:${family.id}`) ?? 0, tools: true }));
  return [{ id: "all", label: COPY.examples.all, count: examples.length }, ...kits, ...families];
}

/** The examples a group and a filter by name leave, newest first. */
export function shownExamples(examples: Example[], hello: Hello | null, group: string, query: string): Example[] {
  const words = query.trim().toLowerCase();
  return examples
    .filter((example) => group === "all" || groupOf(example, hello) === group)
    .filter((example) => !words || example.name.toLowerCase().includes(words) || (example.title ?? example.task).toLowerCase().includes(words))
    .sort((a, b) => b.at_ms - a.at_ms);
}

/** A card's line: its task and how many pictures it holds. */
export function lineOf(example: Example): string {
  const pictures = (example.inputs ?? []).filter((input) => input.type === "image").length;
  return COPY.examples.line(example.task, pictures);
}

/**
 * What Open does: a task this build no longer has is not opened (`gone`); a task with a draft
 * not yet run is asked about first, on the card (`ask`); else the example opens (`open`).
 */
export function openingOf(example: Pick<Example, "task" | "known">, store: Store | null): "gone" | "ask" | "open" {
  if (!example.known) return "gone";
  return draftOf(store, example.task) ? "ask" : "open";
}

/** A choice the example made that fell back, in words: what it asked for and why it isn't used. */
export function fellBackWords(one: FellBack): string {
  const reasons = COPY.examples.fellBack as Record<string, string>;
  return COPY.examples.fellBackLine(one.value, reasons[one.kind] ?? reasons.other!);
}

/** What a draft opened from an example says it came from, if it did. */
export interface FromExample {
  id: string;
  name: string;
  fellBack: FellBack[];
}

export function fromExampleOf(carried: Record<string, unknown>): FromExample | undefined {
  const example = carried.example as Partial<FromExample> | undefined;
  if (!example || typeof example !== "object" || typeof example.name !== "string" || typeof example.id !== "string") return undefined;
  return { id: example.id, name: example.name, fellBack: Array.isArray(example.fellBack) ? example.fellBack : [] };
}
