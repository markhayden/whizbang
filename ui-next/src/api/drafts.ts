// Drafts (frame D3.1's Continue; D3b.1's confirm): a task with its inputs given and not yet
// run, kept in the browser's own storage for the host's fixed address, under the old tree's
// key, so a draft made there opens here. A convenience: storage that is missing, full or
// refused loses drafts and nothing else, so every read and write is guarded. Carried from
// ui/src/drafts.ts (plan mU, task B6, for Home's Continue and a picture picked on Home); the
// task form (task B2a) adds what a draft sent from a result or an example carries.
import type { Picture } from "./types";

export const DRAFTS_KEY = "whizbang.drafts";
/** The most drafts kept: the oldest go first. */
export const DRAFTS_LIMIT = 12;

export interface Draft {
  kit: string;
  task: string;
  /** Each field's value, by the field's name. */
  values: Record<string, unknown>;
  /** What the page knows of the pictures the values name, to show them again. */
  pictures: Record<string, Picture>;
  at: number;
  /** What else a draft carries (a result it was sent from, an example), kept as it was. */
  [more: string]: unknown;
}

export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The page's local storage, or none where it cannot be reached. */
export function localStore(): Store | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isDraft(value: unknown): value is Draft {
  if (typeof value !== "object" || value === null) return false;
  const draft = value as Record<string, unknown>;
  return typeof draft.kit === "string" && typeof draft.task === "string" && typeof draft.values === "object" && draft.values !== null && typeof draft.at === "number";
}

/** Every draft kept, newest first; nothing when storage cannot be read or holds no drafts. */
export function readDrafts(store: Store | null): Draft[] {
  if (!store) return [];
  try {
    const raw = store.getItem(DRAFTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isDraft)
      .map((draft) => ({ ...draft, pictures: typeof draft.pictures === "object" && draft.pictures !== null ? draft.pictures : {} }))
      .sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

function write(store: Store | null, drafts: Draft[]): void {
  if (!store) return;
  try {
    store.setItem(DRAFTS_KEY, JSON.stringify(drafts.slice(0, DRAFTS_LIMIT)));
  } catch {
    // Full or refused: the draft is not kept, and nothing else is lost.
  }
}

/** The draft of one task, if one is kept. */
export function draftOf(store: Store | null, task: string): Draft | undefined {
  return readDrafts(store).find((draft) => draft.task === task);
}

/** Keeps the draft of its task in place of an older one. */
export function saveDraft(store: Store | null, draft: Draft): void {
  write(store, [draft, ...readDrafts(store).filter((kept) => kept.task !== draft.task)]);
}

/** Forgets the draft of a task: it was run, or the person started over (task B2a). */
export function dropDraft(store: Store | null, task: string): void {
  const kept = readDrafts(store);
  if (kept.some((draft) => draft.task === task)) write(store, kept.filter((draft) => draft.task !== task));
}
