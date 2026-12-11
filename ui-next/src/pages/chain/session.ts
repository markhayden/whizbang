// A chain on screen (plan mU, task B9a; frame D3.9), shared by the page's three places: the
// bundle read from the host, the chain's place from the browser's storage, and the current
// step opened as a draft, its linked inputs bound to the new runs of the steps before. Opening
// a step starts nothing: a step runs only when Run is pressed. A session is taken by each
// place that shows the chain and let go when none does.
import { ApiError, type Client } from "../../api/client";
import { localStore } from "../../api/drafts";
import { chainOf, currentStep, openStep, saveChain, showBundle, titlesOf, type BundleSummary, type ChainPlace, type OpenedStep } from "../bundles/bundling";

export interface ChainState {
  bundle: BundleSummary | null;
  place: ChainPlace | null;
  /** The current step's draft, or where the chain stops. */
  opened: OpenedStep | null;
  opening: boolean;
  problem: string | null;
}

export const NOTHING: ChainState = { bundle: null, place: null, opened: null, opening: false, problem: null };

export interface ChainSession {
  get(): ChainState;
  listen(listener: (state: ChainState) => void): () => void;
  /** Stops the chain: its runs stay, and nothing more is opened until the person goes on. */
  stop(): void;
  /** Goes on with a stopped chain: its current step is opened again. */
  goOn(): void;
}

const message = (error: unknown) => (error instanceof ApiError ? error.message : String(error));

export function createSession(client: Client, digest: string, now: () => number = Date.now): ChainSession {
  let state: ChainState = NOTHING;
  const listeners = new Set<(state: ChainState) => void>();
  const set = (next: Partial<ChainState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener(state);
  };
  let asked = 0;
  const open = (place: ChainPlace) => {
    const step = currentStep(place);
    if (place.stopped || step === null) {
      set({ opened: null, opening: false });
      return;
    }
    const mine = (asked += 1);
    set({ opening: true, opened: null, problem: null });
    openStep(client, digest, step, place.runs).then(
      (opened) => mine === asked && set({ opened, opening: false }),
      (error: unknown) => mine === asked && set({ opening: false, problem: message(error) }),
    );
  };
  showBundle(client, digest).then(
    (bundle) => {
      const store = localStore();
      const kept = chainOf(store, digest);
      const place: ChainPlace = kept && kept.steps === bundle.steps.length ? kept : { digest, steps: bundle.steps.length, runs: [], stopped: false, at: now(), titles: titlesOf(bundle) };
      if (!kept) saveChain(store, place);
      set({ bundle, place });
      open(place);
    },
    (error: unknown) => set({ problem: message(error) }),
  );
  const keep = (place: ChainPlace) => {
    saveChain(localStore(), place);
    set({ place });
  };
  return {
    get: () => state,
    listen(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop() {
      if (!state.place) return;
      asked += 1;
      keep({ ...state.place, stopped: true, at: now() });
      set({ opened: null, opening: false });
    },
    goOn() {
      if (!state.place) return;
      const place = { ...state.place, stopped: false, at: now() };
      keep(place);
      open(place);
    },
  };
}

/** The sessions on screen, by the client and digest, each held while a place shows it. */
const held = new Map<string, { client: Client; session: ChainSession; holders: number }>();

export function takeSession(client: Client, digest: string): ChainSession {
  const found = held.get(digest);
  if (found && found.client === client) {
    found.holders += 1;
    return found.session;
  }
  const session = createSession(client, digest);
  held.set(digest, { client, session, holders: 1 });
  return session;
}

export function giveSession(digest: string, session: ChainSession): void {
  const found = held.get(digest);
  if (!found || found.session !== session) return;
  found.holders -= 1;
  // Let go a moment later, so a place shown again at once (a re-render of the page) keeps it.
  if (found.holders <= 0)
    setTimeout(() => {
      const now = held.get(digest);
      if (now && now.session === session && now.holders <= 0) held.delete(digest);
    }, 0);
}
