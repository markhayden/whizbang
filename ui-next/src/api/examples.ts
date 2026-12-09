// Saved examples as a kit page and search offer them (frames D3.2's "Try an example", D6.1's
// Examples): the list, and opening one as a draft of its task, which runs nothing. Carried
// from ui/src/saved.ts (plan m7, task U1). Saving, renaming and deleting one are D3b.1's
// (task B9b). Every text in an answer was escaped by the host; the page puts it in as text.
import { middle } from "../format";
import type { Client } from "./client";
import type { Draft } from "./drafts";

/** An example as `GET /api/examples` lists it. */
export interface Example {
  id: string;
  name: string;
  notes: string;
  task: string;
  title?: string | null;
  kit?: string | null;
  /** Whether this build still has its task: one that does not is read and deleted, not opened. */
  known: boolean;
  run: string;
  at_ms: number;
  picture?: string | null;
}

export async function listExamples(client: Client): Promise<Example[]> {
  const answer = await client.request<{ examples?: Example[] } | undefined>("GET", "/api/examples");
  return Array.isArray(answer?.examples) ? answer.examples : [];
}

/** A choice the example made that this config does not offer now, with the reason's kind. */
export interface FellBack {
  argument: string;
  value: string;
  capability: string;
  kind: string;
  why?: string | null;
}

/** What `POST /api/examples/{id}/open` answers: the draft, and what fell back. */
export interface OpenedExample {
  task: string;
  kit: string | null;
  title: string;
  values: Record<string, unknown>;
  example: { id: string; name: string; notes: string; run: string };
  fell_back: FellBack[];
  /** The example a check's job is read from, and what its call held that no field shows. */
  job_of?: unknown;
  kept?: Record<string, unknown> | null;
}

export function openExample(client: Client, id: string): Promise<OpenedExample> {
  return client.request<OpenedExample>("POST", `/api/examples/${encodeURIComponent(id)}/open`);
}

/** The draft an example opens, as the task form keeps drafts: its values, its pictures, where it came from. */
export function draftOfExample(opened: OpenedExample, now: number): Draft {
  const pictures: Draft["pictures"] = {};
  for (const value of Object.values(opened.values)) {
    for (const one of Array.isArray(value) ? value : [value]) {
      if (typeof one === "string" && /^sha256:[0-9a-f]{64}$/.test(one)) pictures[one] = { id: one, name: `${opened.example.name} · ${middle(one, 14)}` };
    }
  }
  const kept = opened.kept && typeof opened.kept === "object" && Object.keys(opened.kept).length > 0 ? { kept: { ...opened.kept } } : {};
  return {
    kit: opened.kit ?? "",
    task: opened.task,
    values: { ...opened.values },
    pictures,
    at: now,
    ...(opened.job_of ? { jobOf: opened.job_of } : {}),
    ...kept,
    example: { id: opened.example.id, name: opened.example.name, fellBack: opened.fell_back },
  };
}
