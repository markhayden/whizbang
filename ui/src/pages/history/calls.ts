// What History, a report and Copy command ask of the API (plan mU, task B7; carried in meaning
// from ui/src/screens/history/calls.ts): their own calls, kept beside them, through the
// client's token. The filter lives in the address (`#/history?kit=…&result=…&words=…&task=…`),
// so a reload, a restart or a copied address finds the same runs.
import type { Client } from "../../api/client";

/** One run in history, as `GET /api/runs` lists it. */
export interface HistoryRun {
  run: string;
  action: string;
  kit?: string | null;
  title?: string | null;
  words?: string[];
  pictures?: string[];
  result: Result;
  models?: string[];
  time_ms?: number | null;
  cost?: number;
  at_ms?: number | null;
  /** The first picture it was given. */
  thumb?: string | null;
  /** What the run made, by port, type and identity. */
  outputs?: Array<{ port: string; type: string; id: string }>;
}

/** The figures of `runs stats`, as `GET /api/stats` answers them (those History shows). */
export interface Figures {
  runs: number;
  ended?: { completed: number; error: number; invalid: number; cancelled: number; interrupted: number };
  verdicts?: { pass: number; fail: number; unsure: number };
  settled_micros?: number;
}

/** The results a run is listed under, in the order the filter offers them. */
export const RESULTS = ["pass", "fail", "unsure", "done", "cancelled", "error", "interrupted"] as const;
export type Result = (typeof RESULTS)[number];

/** Which runs of replays the list shows, as `replayed=` takes it; `exclude`, the host's default, is left out of the address. */
export const REPLAYED = ["exclude", "include", "only"] as const;

/** The fields of the filter the address may carry: the page's, and `runs stats`'s beside them. */
export const FILTER = ["kit", "task", "result", "words", "action", "model", "backend", "use_case", "matrix", "since", "until", "replayed"];

/** How many runs one page of history lists. */
export const PAGE = 50;

/** The filter of an address, as the API takes it: only its known fields, none empty. */
export function filterOf(query: URLSearchParams): URLSearchParams {
  const kept = new URLSearchParams();
  for (const name of FILTER) {
    const value = query.get(name);
    if (value) kept.set(name, value);
  }
  return kept;
}

/** The address's filter with one field set, or dropped when the value is empty. */
export function withFilter(query: URLSearchParams, name: string, value: string): URLSearchParams {
  const next = filterOf(query);
  if (value) next.set(name, value);
  else next.delete(name);
  return next;
}

/** One page of history under the filter, after the run `before` names. */
export async function listRuns(client: Client, query: URLSearchParams, before?: string, limit = PAGE): Promise<{ runs: HistoryRun[]; more: boolean }> {
  const asked = filterOf(query);
  asked.set("limit", String(limit));
  if (before) asked.set("before", before);
  const answer = await client.request<{ runs?: HistoryRun[]; more?: boolean } | undefined>("GET", `/api/runs?${asked.toString()}`);
  return { runs: Array.isArray(answer?.runs) ? answer.runs : [], more: answer?.more === true };
}

/** The figures of `runs stats` under the filter. */
export function figuresOf(client: Client, query: URLSearchParams): Promise<Figures> {
  const asked = filterOf(query).toString();
  return Promise.resolve(client.request<Figures>("GET", asked ? `/api/stats?${asked}` : "/api/stats"));
}

/** A run's report: the document the host made, pictures inside it. */
export async function reportOf(client: Client, run: string): Promise<string> {
  return (await client.bytes(`/api/runs/${encodeURIComponent(run)}/report`)).text();
}

/** The task a report names in its head, for the name of its download. */
export function taskOfReport(html: string): string | null {
  return /<meta name="task" content="([a-z][a-z0-9_-]{0,63})">/.exec(html)?.[1] ?? null;
}

/** What `GET /api/runs/{id}/command` answers. */
export interface CommandView {
  command: string;
  words?: string[];
  config_changed: boolean;
}

/** The command line that makes the run's call again. */
export function commandOf(client: Client, run: string): Promise<CommandView> {
  return client.request<CommandView>("GET", `/api/runs/${encodeURIComponent(run)}/command`);
}

/** Saves bytes as a download of this name: the browser saves it, nothing is written here. */
export function save(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noreferrer";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
