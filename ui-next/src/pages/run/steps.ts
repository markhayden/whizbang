// A run's steps as the run page shows them (plan mU, task B3; frames 02, 03, 03b, 04 and
// D2.4; D-01): each step from its typed events, as it starts and ends, with what it made as
// it ends; a divider for each attempt after the first; a gap where events were not kept; and
// a recipe's steps still to come, waiting. Then how far the run is, and how it ended, in the
// glossary's words. Pure, so each is tested alone (steps.test.ts). Carried and reshaped from
// ui/src/form.ts's step list.
import type { JournalLine, StepOutput } from "../../api/types";
import { COPY } from "../../copy/glossary";
import type { BadgeKind } from "../../components/Badge";
import { middle } from "../../format";

/** What a poll heard, kept in order: its lines, and gaps of lines the run did not keep. */
export type Heard = Array<JournalLine | { skipped: number; seq: number }>;

/**
 * Adds one poll's answer to what was heard: a gap first when it skipped any. A line at or
 * below the last one heard is heard already (a poll asked again from an earlier point) and
 * is dropped, as is a gap such a poll reports before it.
 */
export function hear(heard: Heard, lines: JournalLine[], skipped: number, after: number): Heard {
  const last = heard.reduce((most, item) => Math.max(most, "skipped" in item ? item.seq + item.skipped - 1 : item.seq), -1);
  const next = [...heard];
  if (skipped > 0 && after > last) next.push({ skipped, seq: after });
  for (const line of lines) if (line.seq > last) next.push(line);
  return next;
}

export type StepState = "done" | "failed" | "running" | "waiting";

export interface StepRow {
  kind: "step";
  key: string;
  name: string;
  state: StepState;
  /** How long it ran, or has run so far. */
  ms?: number;
  /** What it made, as its end said. */
  outputs?: StepOutput[];
  /** The backend that answered it and how long it took, as its last answer said. */
  where?: string;
  /** A failed step's outcome and its run. */
  note?: string;
}

export type StepEntry = StepRow | { kind: "attempt"; key: string; number: number; change?: string } | { kind: "skipped"; key: string; count: number };

/**
 * The step list of a run from its typed events. `waiting` names the task's own steps in
 * order (a recipe's), shown waiting while the run is going; a loop's are the steps its first
 * attempt made.
 */
export function stepsOf(heard: Heard, waiting: readonly string[], now: number, going: boolean): StepEntry[] {
  const entries: StepEntry[] = [];
  const at = new Map<string, number>();
  const started = new Map<string, number>();
  let attempt = 0;
  const firstAttempt: string[] = [];
  const thisAttempt = new Set<string>();
  let running: number | null = null;
  for (const item of heard) {
    if ("skipped" in item) {
      entries.push({ kind: "skipped", key: `skipped-${item.seq}`, count: item.skipped });
      continue;
    }
    const event = item.event;
    if (!event) continue;
    if (event.kind === "attempt_started") {
      attempt = event.number;
      thisAttempt.clear();
      if (event.number > 1) entries.push({ kind: "attempt", key: `attempt-${event.number}`, number: event.number, ...(event.changed ? { change: event.changed } : {}) });
      continue;
    }
    if (event.kind === "answered") {
      const step = running === null ? undefined : entries[running];
      if (step && step.kind === "step") step.where = `${event.backend} · ${event.ms} ms`;
      continue;
    }
    const key = `${event.attempt ?? attempt}:${event.step}`;
    if (event.kind === "step_started") {
      if ((event.attempt ?? attempt) <= 1) firstAttempt.push(event.step);
      thisAttempt.add(event.step);
      started.set(key, item.at_ms);
      at.set(key, entries.length);
      running = entries.length;
      entries.push({ kind: "step", key, name: event.step, state: "running", ms: Math.max(0, now - item.at_ms) });
      continue;
    }
    const begun = started.get(key);
    const ended: StepRow = {
      kind: "step",
      key,
      name: event.step,
      state: event.outcome === "completed" ? "done" : "failed",
      ...(begun === undefined ? {} : { ms: Math.max(0, item.at_ms - begun) }),
      ...(Array.isArray(event.outputs) && event.outputs.length > 0 ? { outputs: event.outputs } : {}),
      ...(event.outcome === "completed" ? {} : { note: COPY.run.stepNote(event.outcome, middle(event.run, 20)) }),
    };
    const place = at.get(key);
    if (place === undefined) {
      thisAttempt.add(event.step);
      entries.push(ended);
    } else {
      const before = entries[place];
      if (before && before.kind === "step" && before.where) ended.where = before.where;
      entries[place] = ended;
    }
    if (running === place) running = null;
  }
  if (going) {
    const still = attempt > 1 ? firstAttempt : waiting;
    // Only the steps after the last one this attempt reached: an attempt that begins later
    // in the task (a retry that keeps what was found) does not wait for the rest.
    const reached = still.reduce((last, name, index) => (thisAttempt.has(name) ? index : last), -1);
    for (const name of still.slice(reached + 1)) {
      if (thisAttempt.has(name)) continue;
      thisAttempt.add(name);
      entries.push({ kind: "step", key: `waiting-${attempt}:${name}`, name, state: "waiting" });
    }
  }
  return entries;
}

/** The attempt a run is on, from its events: 0 for a run that makes none. */
export function attemptOf(heard: Heard): number {
  let attempt = 0;
  for (const item of heard) if (!("skipped" in item) && item.event?.kind === "attempt_started") attempt = item.event.number;
  return attempt;
}

/**
 * How far the run is: the steps of its list done and in all, the step it is on (1-based),
 * and the share of the list done; the share is null when the list cannot say (a loop, whose
 * attempts are not known ahead), so the bar only says it is going.
 */
export function progressOf(entries: StepEntry[], loop: boolean): { done: number; total: number; at: number; share: number | null } {
  const steps = entries.filter((entry): entry is StepRow => entry.kind === "step");
  const done = steps.filter((step) => step.state === "done" || step.state === "failed").length;
  const running = steps.findIndex((step) => step.state === "running");
  const at = running >= 0 ? running + 1 : Math.min(steps.length, done + 1);
  return { done, total: steps.length, at, share: loop || steps.length === 0 ? null : done / steps.length };
}

/** The steps that made what the run's outputs are: the last of the run's steps that ran. */
export function lastStep(entries: StepEntry[]): StepRow | undefined {
  return entries.filter((entry): entry is StepRow => entry.kind === "step" && entry.state !== "waiting").at(-1);
}

/** How a run that ended is said: its badge, by its verdict when it has one, else by its outcome. */
export function endBadge(outcome: string | undefined, verdict: string | null | undefined): BadgeKind {
  if (verdict === "pass") return "held";
  if (verdict === "fail") return "failed";
  if (verdict === "unsure") return "not-sure";
  if (outcome === "completed") return "done";
  if (outcome === "cancelled") return "cancelled";
  return "error";
}

/** The core's words for a step that found nothing (`recipe::runner`): its name and action. */
const FOUND_NOTHING = /the step (\S+) \((\S+)\) found nothing/;

/**
 * A run that ended because a step found nothing, said plainly (presentation only: the
 * record's outcome stays what it is), with what was asked; null for any other end.
 */
export function nothingFound(record: { invalid?: string | null; error?: { message: string } | null; arguments: Array<{ name: string; value: unknown }> }): string | null {
  const said = [record.invalid, record.error?.message].find((words) => typeof words === "string" && FOUND_NOTHING.test(words));
  if (!said) return null;
  const asked = record.arguments.find((one) => ["prompt", "words", "phrase", "query"].includes(one.name) && typeof one.value === "string" && one.value.trim() !== "");
  return typeof asked?.value === "string" ? COPY.run.nothing(asked.value.trim()) : COPY.run.nothingThere;
}

/** The step a failed run ended at, from the engine's words ("the step fill (fill) ended …"), when they name one. */
export function failedStep(message: string | null | undefined): string | null {
  return /the step (\S+) \(/.exec(message ?? "")?.[1] ?? null;
}
