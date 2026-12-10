// "Use it › In whizbang" (frame 05a; O1-81): where a result can go next, from the drafts the
// record route opens (`send_to`). The suggested first: those the result fills, ready ones
// before those that still need something, at most three; then every other, by kit and
// title, never interleaved. Each says it is ready or what it still needs. Pure, so it is
// tested alone (useit.test.ts).
import type { OpenDraft } from "../../api/resume";
import { tasksOf, type Hello, type Task } from "../../api/types";
import { COPY } from "../../copy/glossary";

export interface Destination {
  draft: OpenDraft;
  task: Task | undefined;
  /** What it still needs before it can run, in words, or null when it is ready. */
  needs: string | null;
}

/** The most destinations listed as suggested. */
export const SUGGESTED = 3;

/** What a draft still needs: the first field its task requires that the draft leaves empty. */
export function needsOf(draft: OpenDraft, task: Task | undefined): string | null {
  const given = (value: unknown) => value !== undefined && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0);
  for (const field of task?.fields ?? []) {
    if (!field.required || given(draft.values[field.name])) continue;
    // A check's brief is its job's, read from the run it was sent from.
    if (field.name === "brief" && draft.job_of !== undefined && draft.job_of !== null) continue;
    return COPY.run.needs((field.label ?? field.name).toLowerCase());
  }
  return null;
}

/** The destinations of a result, the suggested first, narrowed to those whose title or line holds the words asked. */
export function destinationsOf(drafts: readonly OpenDraft[], hello: Hello | null, query = ""): { suggested: Destination[]; others: Destination[] } {
  const tasks = tasksOf(hello);
  const words = query.trim().toLowerCase();
  const all = drafts
    .map((draft) => {
      const task = tasks.find((one) => one.name === draft.task && (one.kit ?? null) === (draft.kit ?? null)) ?? tasks.find((one) => one.name === draft.task);
      return { draft, task, needs: needsOf(draft, task) };
    })
    .filter(({ draft, task }) => !words || `${task?.title ?? draft.title} ${draft.line ?? ""} ${task?.purpose ?? ""}`.toLowerCase().includes(words));
  const ranked = all
    .filter((one) => one.draft.from.length > 0)
    .sort((a, b) => Number(a.needs !== null) - Number(b.needs !== null) || b.draft.from.length - a.draft.from.length || titleOf(a).localeCompare(titleOf(b)));
  const suggested = ranked.slice(0, SUGGESTED);
  const others = all.filter((one) => !suggested.includes(one)).sort((a, b) => (a.draft.kit ?? "").localeCompare(b.draft.kit ?? "") || titleOf(a).localeCompare(titleOf(b)));
  return { suggested, others };
}

function titleOf(one: Destination): string {
  return one.task?.title ?? one.draft.title;
}
