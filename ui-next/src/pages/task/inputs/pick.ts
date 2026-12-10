// What picking an input decides, pure so each part is tested alone (plan mU, task B2b; frame
// D6.2): the earlier outputs a binding picker offers, each told apart by what its run was
// asked; a list in order; a picture's size read from its file before it is sent, so a
// panorama is asked about and one over the limit refused; and what a draft's recorded call
// keeps once a picture changes. Carried from ui/src/screens/workspace/Workspace.tsx (plan
// m5, task W1; plan m7, N1's pass).
import type { ListedRun } from "../../../api/data";
import type { TaskField } from "../../../api/types";
import { COPY } from "../../../copy/glossary";
import { ago, middle } from "../../../format";
import { idsOf, labelOf, type Values } from "../form";

/** One earlier output a binding picker offers. */
export interface Binding {
  id: string;
  type: string;
  run: string;
  /** The task that made it, by its title. */
  task: string;
  /** What its run was asked: its words and its pictures' names. */
  asked?: string;
  when: string;
  /** A picture its run was given, drawn beside it. */
  picture?: string;
}

/** The outputs of one type the runs made, newest first, each said as its runs list says it. */
export function bindingsOf(runs: ListedRun[], type: string, now: number): Binding[] {
  return runs.flatMap((run) =>
    (run.outputs ?? [])
      .filter((output) => output.type === type)
      .map((output) => {
        const asked = [...(run.words ?? []), ...(run.pictures ?? [])].join(" · ");
        return {
          id: output.id,
          type,
          run: run.run,
          task: run.title ?? run.action,
          ...(asked ? { asked } : {}),
          when: typeof run.at_ms === "number" ? ago(run.at_ms, now) : "",
          ...(run.thumb ? { picture: run.thumb } : {}),
        };
      }),
  );
}

/**
 * What a binding picker offers: the earlier outputs of its type, and first, when the port
 * holds one that is not among them (sent from a result, dropped here, or kept in a draft)
 * and was not drawn here, that one, named as it was given.
 */
export function offered(bindings: Binding[], type: string, value: unknown, drawn: boolean, names: Record<string, string> = {}): Binding[] {
  if (drawn) return bindings;
  const missing = idsOf(value).filter((id) => !bindings.some((one) => one.id === id));
  return [...missing.map((id) => ({ id, type, run: middle(id, 20), task: COPY.inputs.binding.given, when: "", ...(names[id] ? { asked: names[id] } : {}) })), ...bindings];
}

/**
 * A list of identities with one turned on or off: taken off where it is, or put at the
 * end; undefined once none is left, so a required list says it is not given.
 */
export function toggled(picked: string[], id: string): string[] | undefined {
  const next = picked.includes(id) ? picked.filter((one) => one !== id) : [...picked, id];
  return next.length > 0 ? next : undefined;
}

/** A list with the item at `from` moved to `to`. */
export function moved<T>(items: T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length || from === to) return items;
  const next = items.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

/** What Run says of a list short of its least: the first such field, in its words. */
export function shortOf(fields: TaskField[], values: Values): string | null {
  for (const field of fields) {
    if (field.kind !== "pictures" && field.kind !== "artifact") continue;
    const least = field.count?.min ?? 0;
    const given = idsOf(values[field.name]).length;
    if (given > 0 && given < least) return COPY.inputs.list.short(least - given, labelOf(field));
  }
  return null;
}

/** Where else in the form a picture is given: the label of each other field that holds it. */
export function usedIn(id: string, fields: TaskField[], values: Values, except: string): string[] {
  return fields.filter((field) => field.name !== except && (field.kind === "picture" || field.kind === "pictures") && idsOf(values[field.name]).includes(id)).map(labelOf);
}

/**
 * What a draft keeps of its recorded call once a picture or another input has changed:
 * everything but a recipe's run from a step (`from` and each `from_*` input), which was
 * made from the inputs given then. None when nothing is left.
 */
export function withoutFrom(kept: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!kept) return kept;
  const left = Object.fromEntries(Object.entries(kept).filter(([name]) => name !== "from" && !name.startsWith("from_")));
  return Object.keys(left).length > 0 ? left : undefined;
}

/** The call's arguments with the job a check takes from a run, and no brief beside it. */
export function withJob(args: Record<string, unknown>, jobOf: unknown): Record<string, unknown> {
  if (jobOf === undefined || jobOf === null) return args;
  const next: Record<string, unknown> = { ...args, job_of: jobOf };
  delete next.brief;
  return next;
}

/** The most pixels the host decodes in a picture (the core's limit, 50 million). */
export const MOST_PIXELS = 50_000_000;

/** A picture's size, read from its file's header: a PNG's IHDR or a JPEG's frame. */
export function headerSize(bytes: Uint8Array): { width: number; height: number } | null {
  const at = (i: number) => bytes[i] ?? 0;
  const u32 = (i: number) => ((at(i) << 24) >>> 0) + (at(i + 1) << 16) + (at(i + 2) << 8) + at(i + 3);
  const u16 = (i: number) => (at(i) << 8) + at(i + 1);
  if (bytes.length >= 24 && at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return { width: u32(16), height: u32(20) };
  if (bytes.length < 4 || at(0) !== 0xff || at(1) !== 0xd8) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (at(i) !== 0xff) return null;
    const marker = at(i + 1);
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    // A frame's header: any start of frame but the huffman, arithmetic and colour tables.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { width: u16(i + 7), height: u16(i + 5) };
    i += 2 + u16(i + 2);
  }
  return null;
}

/** Whether a picture of this size is asked about as a panorama: twice as wide as tall. */
export function twoToOne(size: { width: number; height: number }): boolean {
  return size.width > 0 && size.width === size.height * 2;
}

/** Whether a picture of this size is over what the host decodes. */
export function overLimit(size: { width: number; height: number }): boolean {
  return size.width * size.height > MOST_PIXELS;
}

/** A file's size, from the first bytes of it; none when it cannot be read or says none. */
export async function sizeOfFile(file: Blob): Promise<{ width: number; height: number } | null> {
  try {
    return headerSize(new Uint8Array(await file.slice(0, 65_536).arrayBuffer()));
  } catch {
    return null;
  }
}
