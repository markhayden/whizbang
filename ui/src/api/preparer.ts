// Carried from ui/src/preparer.ts (plan mU, task B1b, item 5; spec decision 6).
// Preparing on every change (plan m5, task W1, item 5): a change waits 300 ms for the next,
// so typing prepares once; and an answer to an older preparation than the newest asked for
// is dropped, so what the page shows is always what it last asked.
//
// A change makes every preparation already out old at once, before its own is sent: an
// answer that comes back while the new call waits out the pause is of the call before, and
// is dropped (finding O1-33). Each answer names the call it is of, so the page can hold it
// against the values it shows rather than trust that it is the newest.
import type { Prepared } from "./types";

/** How long a change waits for the next before the call is prepared. */
export const PREPARE_DEBOUNCE_MS = 300;

/** The call a preparation is of: what was sent to prepare. */
export interface PreparedFor {
  action: string;
  args: Record<string, unknown>;
}

export interface Preparer {
  /** The call changed: prepare it once no further change comes for the debounce. */
  change(action: string, args: Record<string, unknown>): void;
  /** Prepare now, without waiting: after a stale start. */
  now(action: string, args: Record<string, unknown>): void;
  stop(): void;
}

export interface PreparerOptions {
  prepare: (action: string, args: Record<string, unknown>) => Promise<Prepared>;
  /** The answer to the newest call asked for, and only that one, with the call it is of. */
  onAnswer: (answer: Prepared, call: PreparedFor) => void;
  /** The failure of the newest call asked for, and only that one, with the call it is of. */
  onError: (error: unknown, call: PreparedFor) => void;
  /** Whether a preparation is waiting or out: the plan block is shown as stale meanwhile. */
  onBusy: (busy: boolean) => void;
  delay?: number;
  timers?: { set: (run: () => void, ms: number) => unknown; clear: (timer: unknown) => void };
}

/**
 * The key a call is held by: the same action and arguments, the same key, whatever order
 * the arguments' fields were set in.
 */
export function callKey(action: string, args: Record<string, unknown>): string {
  return JSON.stringify([action, sortedKeys(args)]);
}

/** A value with every object's fields in the order of their names, at every depth. */
function sortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortedKeys);
  if (value === null || typeof value !== "object") return value;
  const sorted: Record<string, unknown> = {};
  for (const name of Object.keys(value).sort()) sorted[name] = sortedKeys((value as Record<string, unknown>)[name]);
  return sorted;
}

export function createPreparer(options: PreparerOptions): Preparer {
  const delay = options.delay ?? PREPARE_DEBOUNCE_MS;
  const timers = options.timers ?? {
    set: (run: () => void, ms: number) => setTimeout(run, ms),
    clear: (timer: unknown) => clearTimeout(timer as ReturnType<typeof setTimeout>),
  };
  let timer: unknown;
  // The newest call asked for: a change, a prepare now, or a stop moves it on, and only an
  // answer to a call sent under the newest is taken.
  let asked = 0;
  let stopped = false;
  const send = (action: string, args: Record<string, unknown>) => {
    timer = undefined;
    const mine = asked;
    options.prepare(action, args).then(
      (answer) => {
        if (stopped || mine !== asked) return;
        options.onBusy(false);
        options.onAnswer(answer, { action, args });
      },
      (error: unknown) => {
        if (stopped || mine !== asked) return;
        options.onBusy(false);
        options.onError(error, { action, args });
      },
    );
  };
  const ask = () => {
    asked += 1;
    if (timer !== undefined) timers.clear(timer);
    timer = undefined;
    options.onBusy(true);
  };
  return {
    change: (action, args) => {
      if (stopped) return;
      ask();
      timer = timers.set(() => send(action, args), delay);
    },
    now: (action, args) => {
      if (stopped) return;
      ask();
      send(action, args);
    },
    stop: () => {
      stopped = true;
      asked += 1;
      if (timer !== undefined) timers.clear(timer);
    },
  };
}
