// What the comparison of two saved runs lays out (frame D3.7; plan mU, task B9b): the rows of
// what differs, grouped as the frame groups them (Asked, Resolved, Inputs and outcome), the
// picture each side shows, and the pin, kept to the address's baseline. Pure, so each is
// tested alone (compare.test.ts).
import { savePin, type CompareRow, type CompareSide, type Compared, type Pin } from "../../api/compare";
import type { Store } from "../../api/drafts";
import { dollars, elapsed, middle } from "../../format";
import { hrefOf } from "../../shell/routes";

/** One row of the right panel: its name, the two values in words, whether they differ. */
export interface Line {
  name: string;
  baseline: string;
  attempt: string;
  differs: boolean;
}

export interface Group {
  title: string;
  lines: Line[];
}

const IDENTITY = /^sha256:[0-9a-f]{64}$/;

/** A value as the panel says it: an identity shortened, nothing as a dash. */
export function valueWords(value: string | null): string {
  if (value === null || value === "") return "—";
  return IDENTITY.test(value) ? middle(value, 16) : value;
}

/** How a side ended, in the badge's words: its verdict when it was checked, else its outcome. */
export function endedWords(side: CompareSide): string {
  const word = side.verdict?.word;
  if (word === "pass") return "held";
  if (word === "fail") return "failed";
  if (word === "unsure") return "not sure";
  if (word) return word.replace(/_/g, " ");
  if (side.outcome === "completed") return "done";
  return side.outcome.replace(/_/g, " ");
}

function line(row: CompareRow): Line {
  return { name: row.name, baseline: valueWords(row.baseline), attempt: valueWords(row.attempt), differs: row.differs };
}

function made(name: string, baseline: string, attempt: string): Line {
  return { name, baseline, attempt, differs: baseline !== attempt };
}

/**
 * The groups of what differs: what was asked (the arguments, then the settings), what the
 * host resolved (each capability's backend and model), and the inputs with the outcome (the
 * inputs and outputs, how each ended, its time and its whole run's cost).
 */
export function groupsOf(compared: Compared): Group[] {
  const of = (sections: CompareRow["section"][]) => compared.rows.filter((row) => sections.includes(row.section)).map(line);
  const { baseline, attempt } = compared;
  const time = (side: CompareSide) => (typeof side.time_ms === "number" ? elapsed(side.time_ms) : "—");
  const outcome = [
    made("outcome", endedWords(baseline), endedWords(attempt)),
    made("time", time(baseline), time(attempt)),
    made("cost, whole run", dollars(baseline.cost.total), dollars(attempt.cost.total)),
  ];
  return [
    { title: "Asked", lines: of(["asked", "settings"]) },
    { title: "Resolved", lines: of(["resolved"]) },
    { title: "Inputs and outcome", lines: [...of(["inputs", "outputs"]), ...outcome] },
  ];
}

/** The groups shown: every row, or only those that differ; a group left with none is not shown. */
export function shownGroups(groups: Group[], all: boolean): Group[] {
  return groups.map((group) => ({ ...group, lines: all ? group.lines : group.lines.filter((one) => one.differs) })).filter((group) => group.lines.length > 0);
}

/** How many rows differ. */
export function differing(groups: Group[]): number {
  return groups.reduce((sum, group) => sum + group.lines.filter((one) => one.differs).length, 0);
}

/** The picture a side shows: its first picture made, else its first picture given. */
export function pictureOf(side: CompareSide): string | null {
  return side.outputs.find((one) => one.type === "image")?.id ?? side.inputs.find((one) => one.type === "image")?.id ?? null;
}

/** The address of a comparison. */
export function compareHref(baseline: string, attempt?: string): string {
  return hrefOf(attempt ? { name: "compare", baseline, attempt } : { name: "compare", baseline });
}

/** Where Swap goes: the attempt becomes the baseline. */
export function swapped(compared: Pick<Compared, "baseline" | "attempt">): string {
  return compareHref(compared.attempt.run, compared.baseline.run);
}

/**
 * The pin the page keeps once a comparison is open: the address's baseline, with its task,
 * so a reload, or a run opened next, finds the same baseline.
 */
export function keepPin(store: Store | null, baseline: string, action: string): Pin {
  const pin = { run: baseline, action };
  savePin(store, pin);
  return pin;
}

/**
 * What a run's page offers with the pin (task B9b, on the run page's actions): Compare when
 * a baseline of the same task is pinned and it is another run; Pin when it is not the pin.
 */
export function pinOffers(pin: Pin | null, run: string, action: string | null): { pin: boolean; compare: string | null } {
  const same = pin !== null && pin.run === run;
  const compare = pin && !same && action && pin.action === action ? compareHref(pin.run, run) : null;
  return { pin: !same, compare };
}
