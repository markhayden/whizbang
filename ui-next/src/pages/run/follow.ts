// Following one run (plan mU, task B3; D-01; plan m5, "Live progress is polled"): its events
// polled after the last the page has, kept in order with the gaps it did not keep; once it
// has ended, its record, and, for a run that offers Continue, the preparation of that draft,
// which says before Run whether what is left would be sent where the config does not allow
// (O1-64). The run belongs to the host, not to the page: a reload or a new tab follows it
// again from its first event. The run page's three places (the inputs, the picture, the
// steps) read one follower, shared while any of them shows the run; the last to go stops it.
import { ApiError, type Client } from "../../api/client";
import type { Draft } from "../../api/drafts";
import { fetchRecord, type RunRecordView } from "../../api/resume";
import type { Polled, Prepared } from "../../api/types";
import { hear, type Heard } from "./steps";

export interface Followed {
  last: Polled | null;
  heard: Heard;
  action: string | null;
  arguments: Record<string, unknown> | null;
  /** A refusal that ends the following (no such run), or a Stop the host refused. */
  problem: ApiError | null;
  /** The host has not answered the last poll: it is asked again by itself. */
  lost: boolean;
  stopping: boolean;
  record: RunRecordView | null;
  /** Why the ended run's record could not be read; "Try now" asks again. */
  recordProblem: string | null;
  /** A draft a result would open in place of an unrun draft of its task, waiting for a yes. */
  asking: Asking | null;
  /** The preparation of the run's Continue draft, once read. */
  next: Prepared | null;
}

/** A draft waiting for a yes before it replaces an unrun draft of the same task. */
export interface Asking {
  title: string;
  draft: Draft;
  href: string;
}

export const START: Followed = { last: null, heard: [], action: null, arguments: null, problem: null, lost: false, stopping: false, record: null, recordProblem: null, asking: null, next: null };

/** Whether a polled state is a run still going. */
export function going(last: Polled | null): boolean {
  return last === null || last.state === "running" || last.state === "stopping";
}

export interface Follower {
  get(): Followed;
  listen(listener: (state: Followed) => void): () => void;
  stop(): void;
  /** Ask at once, after a lost connection or a record that could not be read ("Try now"). */
  retry(): void;
  /** Hold a draft for a yes, or let it go (null). */
  ask(asking: Asking | null): void;
  /** Ask the host to stop the run; what it ends as comes by the poll. */
  cancel(): void;
}

/** Follows a run until it is told to stop: its events, then its record, then its Continue's preparation. */
export function follow(client: Client, id: string): Follower {
  let state: Followed = START;
  let after = 0;
  let gone = false;
  let stopPoll: (() => void) | null = null;
  const listeners = new Set<(state: Followed) => void>();
  const set = (change: Partial<Followed> | ((now: Followed) => Partial<Followed>)) => {
    if (gone) return;
    state = { ...state, ...(typeof change === "function" ? change(state) : change) };
    for (const listener of [...listeners]) listener(state);
  };
  const ended = () => {
    set({ recordProblem: null });
    fetchRecord(client, id).then(
      (record) => {
        set({ record, recordProblem: null });
        const draft = record.continue;
        if (!draft) return;
        client.prepare(draft.task, { ...draft.values, ...(draft.kept ?? {}) }).then(
          (next) => set({ next }),
          () => undefined,
        );
      },
      (error: unknown) => set({ recordProblem: error instanceof ApiError ? error.message : String(error) }),
    );
  };
  const poll = () => {
    stopPoll?.();
    // Asked again after a lost connection, it goes on from the last event the page has.
    stopPoll = client.pollRun(
      id,
      (answer) => {
        const events = Array.isArray(answer.events) ? answer.events : [];
        set((now) => ({
          last: answer,
          heard: hear(now.heard, events, answer.skipped ?? 0, after),
          action: now.action ?? answer.action ?? null,
          arguments: now.arguments ?? answer.arguments ?? null,
          lost: false,
          problem: null,
        }));
        after = answer.next;
        if (!going(answer)) ended();
      },
      (error) => set(error.status === 0 || error.status === 503 || error.status === 429 ? { lost: true } : { problem: error, lost: false }),
      after,
    );
  };
  poll();
  return {
    get: () => state,
    listen: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    stop: () => {
      gone = true;
      stopPoll?.();
      listeners.clear();
    },
    retry: () => {
      if (going(state.last)) poll();
      else if (!state.record) ended();
    },
    ask: (asking) => set({ asking }),
    cancel: () => {
      set({ stopping: true, problem: null });
      client.cancelRun(id).catch((error: unknown) => set({ stopping: false, problem: error instanceof ApiError ? error : new ApiError(0, String(error)) }));
    },
  };
}

/**
 * The follower of each run on screen, shared by its places and counted: the first to show a
 * run starts following it, the last to go stops it.
 */
export const followers = (() => {
  const held = new Map<string, { follower: Follower; users: number; client: Client }>();
  return {
    take(client: Client, id: string): Follower {
      let entry = held.get(id);
      if (!entry || entry.client !== client) {
        entry?.follower.stop();
        entry = { follower: follow(client, id), users: 0, client };
        held.set(id, entry);
      }
      entry.users += 1;
      return entry.follower;
    },
    give(id: string, follower: Follower): void {
      const entry = held.get(id);
      if (!entry || entry.follower !== follower) return;
      entry.users -= 1;
      if (entry.users > 0) return;
      entry.follower.stop();
      held.delete(id);
    },
  };
})();
