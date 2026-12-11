// Comparing two saved runs of one task (frame D3.7; plan mU, task B9b): what
// `GET /api/compare/{baseline}/{attempt}` answers, and the baseline the page has pinned,
// kept in the browser's storage under the old tree's key, so a pin made there holds here.
// The pin is in the page's address too (`#/compare/<baseline>/<attempt>`), so a reload keeps
// it even where storage is refused. Carried from ui/src/saved.ts (plan m7, task U1). Every
// text in an answer was escaped by the host; the page puts it in as text.
import type { Client } from "./client";
import type { Store } from "./drafts";

/** One side of a comparison: a run, how it ended, its time, and its family's cost. */
export interface CompareSide {
  run: string;
  action: string;
  title?: string | null;
  outcome: string;
  verdict?: { word: string; why: string } | null;
  start_ms?: number | null;
  end_ms?: number;
  time_ms?: number | null;
  inputs: Array<{ port: string; type: string; id: string }>;
  outputs: Array<{ port: string; type: string; id: string }>;
  cost: { lines?: Array<{ capability: string; backend: string; model: string; requests: number; cost: number; free: boolean }>; total: number; unresolved?: number };
  models?: string[];
  /** How many runs the family holds, and whether every one was read. */
  runs?: number;
  whole?: boolean;
}

/** One row of what differs, as the host says it: its section, its name, the two values. */
export interface CompareRow {
  section: "asked" | "resolved" | "settings" | "inputs" | "outputs";
  name: string;
  baseline: string | null;
  attempt: string | null;
  differs: boolean;
}

/** What `GET /api/compare/{baseline}/{attempt}` answers. */
export interface Compared {
  action: string;
  baseline: CompareSide;
  attempt: CompareSide;
  rows: CompareRow[];
}

export function fetchCompare(client: Client, baseline: string, attempt: string): Promise<Compared> {
  return client.request<Compared>("GET", `/api/compare/${encodeURIComponent(baseline)}/${encodeURIComponent(attempt)}`);
}

/** The baseline the page has pinned: a run and its task. */
export interface Pin {
  run: string;
  action: string;
}

export const PIN_KEY = "whizbang.baseline";

export function readPin(store: Store | null): Pin | null {
  if (!store) return null;
  try {
    const raw = store.getItem(PIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Pin>;
    return typeof parsed.run === "string" && typeof parsed.action === "string" ? { run: parsed.run, action: parsed.action } : null;
  } catch {
    return null;
  }
}

/** Pins a baseline, or clears the pin; storage that is full or refused keeps nothing, and the address still holds it. */
export function savePin(store: Store | null, pin: Pin | null): void {
  if (!store) return;
  try {
    store.setItem(PIN_KEY, pin ? JSON.stringify(pin) : "");
  } catch {
    // Full or refused: the address still holds the pin.
  }
}
