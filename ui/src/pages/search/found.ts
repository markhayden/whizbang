// What search finds (frame D6.1; O1-10, P-E): the tools first, then the tasks, the examples
// and the pictures, each kind its own lane, always in that order, each lane counted and said
// empty in its own words. Pure, so it is tested alone (search.test.ts); the palette only lays
// it out and moves through its rows.
import type { Example } from "../../api/examples";
import { shownName, type LibraryPicture } from "../../api/library";
import { tasksOf, type Hello } from "../../api/types";
import { kitTone, type Tone } from "../../components/kitTone";
import { hrefOf } from "../../shell/routes";

export type Lane = "tools" | "tasks" | "examples" | "pictures";

/** The lanes, in the one order search keeps. */
export const LANES: readonly Lane[] = ["tools", "tasks", "examples", "pictures"];

export interface FoundRow {
  /** Unique among the rows. */
  key: string;
  lane: Lane;
  /** The name before the words: a tool's code name, a task's kit, an example's task. */
  tag: string;
  /** A task's kit's tone, for its tag. */
  tone?: Tone;
  title: string;
  /** What follows the title, after a dot. */
  line?: string;
  /** Where picking it goes; an example has none, since it is opened as a draft. */
  href?: string;
  example?: Example;
}

export interface FoundLane {
  lane: Lane;
  /** How many match, all told; `rows` holds at most a lane's share of them. */
  count: number;
  rows: FoundRow[];
}

export interface Found {
  lanes: FoundLane[];
  /** Every row shown, in the order the arrows move through them. */
  rows: FoundRow[];
}

/** The words of a query, without case. */
export function wordsOf(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/** Whether every word is in one of the texts, without case. */
export function matches(texts: Array<string | null | undefined>, words: string[]): boolean {
  const said = texts.filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => said.includes(word));
}

export interface Searched {
  hello: Hello | null;
  examples: Example[];
  pictures: LibraryPicture[];
}

/** What a query finds: each lane's matches, at most `each` shown of each. */
export function find(searched: Searched, query: string, each = 5): Found {
  const words = wordsOf(query);
  const kits = Array.isArray(searched.hello?.kits) ? searched.hello.kits : [];
  const kitName = (id: string | null | undefined) => kits.find((kit) => kit.id === id)?.name ?? id ?? "";
  const toneOf = (id: string | null | undefined) => kitTone(Math.max(0, kits.findIndex((kit) => kit.id === id)));
  const all = tasksOf(searched.hello);
  const tools: FoundRow[] = all
    .filter((task) => task.kind === "primitive")
    .filter((tool) => matches([tool.name, tool.title, tool.purpose], words))
    .map((tool) => ({ key: `tool:${tool.name}`, lane: "tools", tag: tool.name, title: tool.purpose || tool.title || tool.name, href: hrefOf({ name: "record", record: tool.name }) }));
  const tasks: FoundRow[] = all
    .filter((task) => task.kind !== "primitive")
    .filter((task) => matches([task.title, task.name, task.purpose, kitName(task.kit)], words))
    .map((task) => ({
      key: `task:${task.kit ?? ""}/${task.name}`,
      lane: "tasks",
      tag: kitName(task.kit),
      tone: toneOf(task.kit),
      title: task.title ?? task.name,
      line: task.purpose,
      href: hrefOf({ name: "kit", kit: task.kit ?? "", task: task.name }),
    }));
  const examples: FoundRow[] = searched.examples
    .filter((example) => example.known)
    .filter((example) => matches([example.name, example.title, example.task, kitName(example.kit)], words))
    .map((example) => ({ key: `example:${example.id}`, lane: "examples", tag: example.task, title: example.name, line: example.title ?? undefined, example }));
  const pictures: FoundRow[] = searched.pictures
    .filter((picture) => matches([shownName(picture)], words))
    .map((picture) => ({ key: `picture:${picture.id}`, lane: "pictures", tag: "", title: shownName(picture), href: hrefOf({ name: "home", picture: picture.id }) }));
  const byLane: Record<Lane, FoundRow[]> = { tools, tasks, examples, pictures };
  const lanes = LANES.map((lane) => ({ lane, count: byLane[lane].length, rows: byLane[lane].slice(0, each) }));
  return { lanes, rows: lanes.flatMap((lane) => lane.rows) };
}
