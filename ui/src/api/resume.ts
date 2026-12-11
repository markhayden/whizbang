// A run that ended, as the run page reads it (plan mU, task B3; ADR 0041's record route and
// task B0c's rows of it): its record, and the drafts it opens: Run again (its own task, with
// its inputs), Send to (another task, filled from its outputs) and Continue (its own task,
// from the step it stopped, failed or was cancelled at). A draft is written as the task form
// keeps drafts (api/drafts.ts), a sent one with the `Sent` the form's first line reads, so
// changing it changes nothing of the run. Every text in an answer was escaped by the host;
// the page puts it in as text.
import { COPY } from "../copy/glossary";
import { middle } from "../format";
import { IDENTITY, type Client } from "./client";
import type { Draft } from "./drafts";
import type { Picture } from "./types";

/** One input or output of a run: its port, its artifact's type and its identity. */
export interface Artifact {
  port: string;
  type: string;
  id: string;
  /** For a mask, the picture it lies on, when the host found it. */
  on?: string | null;
  /** For a mask, its core's pixels and their share of its pixels (task B0f). */
  core_px?: number | null;
  share?: number | null;
}

/** A draft a result opens: in another task (Send to), its own (Run again), or from a step (Continue). */
export interface OpenDraft {
  task: string;
  kit: string | null;
  title: string;
  values: Record<string, unknown>;
  /** The fields the run filled, tagged "from the run" in the draft. */
  from: string[];
  /** What the draft gets, in words. */
  line?: string;
  /** The run, example or bundle's step whose job a check takes, read by the host. */
  job_of?: unknown;
  /** What the run held that no field shows, sent as it was. */
  kept?: Record<string, unknown>;
}

/** Continue's draft (task B0c): Run again's, and where it starts. */
export interface ContinueDraft extends OpenDraft {
  continues: { run: string; step: string };
  case: "stopped" | "failed" | "cancelled";
  kept_steps: string[];
  runs: string[];
  again: Array<{ step: string; why: string }>;
  before: string[];
  dropped: string[];
}

/** What `GET /api/runs/{id}/record` answers, as far as the run page reads it. */
export interface RunRecordView {
  run: string;
  action: string | null;
  title?: string | null;
  outcome: string;
  error?: { kind: string; message: string } | null;
  invalid?: string | null;
  start_ms?: number | null;
  end_ms?: number;
  arguments: Array<{ name: string; value: unknown }>;
  inputs: Artifact[];
  outputs: Artifact[];
  verdict?: { word: string; why: string; reasons: string[] } | null;
  cost?: { lines: Array<{ capability: string; backend: string; model: string; requests: number; cost: number; free: boolean }>; total: number };
  send_to?: OpenDraft[];
  again?: OpenDraft | null;
  continue?: ContinueDraft | null;
  continued?: { run: string; step: string; case: string; gone: boolean } | null;
  /** What the run's tool measured, by name (task B0f's counts among them). */
  measurements?: Array<{ name: string; value: number; unit: string }>;
  /** A labels run's classes: those it found, and those it does not know with the closest (B0f). */
  labels?: { known: Array<{ name: string; pixels: number; score?: number | null }>; unknown: Array<{ name: string; closest: string[] }>; unknown_left_out: number } | null;
  /** The share of the picture a fill repainted (D-04). */
  painted_share?: number | null;
}

/** The record of a run that ended. */
export function fetchRecord(client: Client, run: string): Promise<RunRecordView> {
  return client.request<RunRecordView>("GET", `/api/runs/${encodeURIComponent(run)}/record`);
}

/** What a sent draft carries of where it came from (the task form's `Sent`, frame D6.2). */
export interface SentFrom {
  run: string;
  /** The sending task's kit, by its id. */
  kit: string;
  title: string;
  at: number;
  fields: string[];
  jobOf?: unknown;
}

/** What a continue draft carries of the run it continues, under `continued`. */
export type Continued = Pick<ContinueDraft, "continues" | "case" | "kept_steps" | "runs" | "again" | "before" | "dropped">;

/**
 * The draft a result opens, as the task form keeps drafts: its values; the pictures they
 * name, each named by whose it is (the run's result, or its picture) until the library's
 * card names it; and, for Send to, where it was sent from; for Run again and Continue, what
 * the run held that no field shows; for Continue, where it starts.
 */
export function draftFrom(open: OpenDraft, record: RunRecordView, how: "again" | "send" | "continue", now: number, senderKit = ""): Draft {
  const pictures: Record<string, Picture> = {};
  const short = middle(record.run, 16);
  for (const value of Object.values(open.values)) {
    for (const one of Array.isArray(value) ? value : [value]) {
      if (typeof one !== "string" || !IDENTITY.test(one)) continue;
      const name = record.outputs.some((output) => output.id === one) ? COPY.run.named.result(short) : record.inputs.some((input) => input.id === one) ? COPY.run.named.picture(short) : "";
      if (name) pictures[one] = { id: one, name };
    }
  }
  const draft: Draft = { kit: open.kit ?? "", task: open.task, values: { ...open.values }, pictures, at: now };
  if (how === "send") {
    const sent: SentFrom = { run: record.run, kit: record.again?.kit ?? senderKit, title: record.title ?? record.action ?? "", at: record.end_ms ?? now, fields: [...open.from], ...(open.job_of !== undefined && open.job_of !== null ? { jobOf: open.job_of } : {}) };
    draft.sent = sent;
    return draft;
  }
  if (open.job_of !== undefined && open.job_of !== null) draft.jobOf = open.job_of;
  if (open.kept && Object.keys(open.kept).length > 0) draft.kept = { ...open.kept };
  if (how === "continue") {
    const go = open as ContinueDraft;
    const continued: Continued = { continues: go.continues, case: go.case, kept_steps: go.kept_steps, runs: go.runs, again: go.again ?? [], before: go.before ?? [], dropped: go.dropped ?? [] };
    draft.continued = continued;
  }
  return draft;
}

/** What a continue draft carries, when it carries one. */
export function continuedOf(carried: Record<string, unknown>): Continued | undefined {
  const said = carried.continued as Partial<Continued> | undefined;
  return said && typeof said.continues?.run === "string" && typeof said.continues.step === "string" && Array.isArray(said.runs) ? ({ kept_steps: [], again: [], before: [], dropped: [], case: "stopped", ...said } as Continued) : undefined;
}

/**
 * A continue draft after a field changed: a change to a field a step before its start takes
 * makes it an ordinary run of the whole recipe (task B0c, item 6), so where it starts and
 * what crosses to it are let go of; a change used only from there on keeps it.
 */
export function afterChange(carried: Record<string, unknown>, field: string): Record<string, unknown> {
  const continued = continuedOf(carried);
  if (!continued || !continued.before.includes(field)) return carried;
  const next = { ...carried };
  delete next.continued;
  const kept = { ...((carried.kept as Record<string, unknown> | undefined) ?? {}) };
  for (const name of continued.dropped) delete kept[name];
  if (Object.keys(kept).length > 0) next.kept = kept;
  else delete next.kept;
  return next;
}

/** What of a draft says what it would run: everything but when it was kept and how its pictures are named. */
function said(draft: Draft): string {
  const sorted = (value: unknown): unknown =>
    Array.isArray(value) ? value.map(sorted) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, one]) => [key, sorted(one)])) : value;
  const { at: _at, pictures: _pictures, ...rest } = draft;
  return JSON.stringify(sorted(rest));
}

/** Whether two drafts of a task would run the same: one may replace the other without asking. */
export function sameDraft(a: Draft, b: Draft): boolean {
  return said(a) === said(b);
}
