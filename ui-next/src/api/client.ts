// The page's client of the playground API (ADR 0041), carried from ui/src/api.ts (plan mU,
// task B1b, item 5; spec decision 6). Every call carries the launch token in
// `Authorization: Bearer`, never in a cookie. A refusal becomes an `ApiError` whose sentence
// the page shows. Uploads are held to two at once and the rest queued, so of Chrome's six
// connections to the host at least four are left for polls, Stop and Quit. A run open on
// screen is polled with the events after the last one the page has: every 250 ms while
// events come, backing off to once a second while none do.
import type { DrawnShape, Hello, OpenRun, Picture, Polled, Prepared } from "./types";

/** A refusal or a failure, with the sentence the page shows. */
export class ApiError extends Error {
  readonly status: number;
  /** The kind of refusal the host named (`stale`, `conflict`, …), when it named one. */
  readonly kind: string | undefined;
  /** The `Retry-After` a 429 carried, as the host said it. */
  readonly retryAfter: string | undefined;
  constructor(status: number, sentence: string, kind?: string, retryAfter?: string) {
    super(sentence);
    this.status = status;
    this.kind = kind;
    this.retryAfter = retryAfter;
    this.name = "ApiError";
  }
}

/** The sentence for a status when the host gave none. */
export function sentenceFor(status: number): string {
  switch (status) {
    case 0:
      return "The playground's host is not answering. Run whizbang play again.";
    case 401:
      return "This page's key is not the host's: it is from an earlier launch, or missing. Run whizbang play again, which opens the page with a new one.";
    case 403:
      return "The host refused a request from this page.";
    case 409:
      return "What this would run has changed since it was prepared, or another run holds its id. Prepare it again and run it.";
    case 413:
      return "That is too large for the host.";
    case 415:
      return "The host does not take that kind of file.";
    case 429:
      return "The host is busy; try again in a moment.";
    case 503:
      return "The host is stopping.";
    default:
      return `The host answered ${status}.`;
  }
}

/** A queue that runs at most `limit` tasks at once, in the order they were added. */
export class Limiter {
  private running = 0;
  private readonly waiting: Array<() => void> = [];
  constructor(private readonly limit: number) {}
  get active(): number {
    return this.running;
  }
  get queued(): number {
    return this.waiting.length;
  }
  run<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        this.running += 1;
        task()
          .then(resolve, reject)
          .finally(() => {
            this.running -= 1;
            this.waiting.shift()?.();
          });
      };
      if (this.running < this.limit) start();
      else this.waiting.push(start);
    });
  }
}

/** What `POST /api/runs` is given: the call, the handle of its preparation, its request id. */
export interface RunStart {
  action: string;
  arguments: Record<string, unknown>;
  /** The handle `POST /api/prepare` answered for exactly these arguments. */
  handle: string;
  /** A step of a guided chain replay (plan m7, task U2): the bundle and the step it makes again. */
  replay?: { bundle: string; step: number };
  /** A run continued from the step it stopped, failed or was cancelled at (task B0c): the run and that step. */
  continues?: { run: string; step: string };
}

/** What `POST /api/runs` answers: the run it started, or the one its request id started. */
export interface Started {
  run: string;
}

/**
 * A new request id: the page makes one for each Run pressed and sends it again on every
 * retry of that start, so the host answers the run it started rather than a second one
 * (ADR 0007; plan m5, task W1, item 1).
 */
export function newRequestId(random: () => string = () => globalThis.crypto.randomUUID()): string {
  return `play-${random()}`;
}

/** How often a start whose answer was lost is sent again, with the same request id. */
export const START_TRIES = 3;

/** The most artifacts and thumbnails the page fetches at once. */
export const ARTIFACTS_AT_ONCE = 2;
/**
 * How many `blob:` addresses the page keeps; past it the oldest that no mounted picture
 * holds is revoked.
 */
export const BLOBS_KEPT = 64;
/** How often an artifact the host answered 429 is asked for, in all. */
export const ARTIFACT_TRIES = 4;
/** The longest wait before an artifact is asked for again. */
export const ARTIFACT_RETRY_MAX_MS = 4000;

/**
 * The wait before an artifact the host answered 429 is asked for again: its `Retry-After`
 * seconds (1 when it says none), doubled for each try after the first, at most 4 s. The
 * host makes at most two at once for every tab, and each tab fetches two.
 */
export function artifactRetryMs(retryAfter: string | null, attempt: number): number {
  const said = Number(retryAfter);
  const base = Number.isFinite(said) && said > 0 ? said * 1000 : 1000;
  return Math.min(ARTIFACT_RETRY_MAX_MS, base * 2 ** Math.max(0, attempt - 1));
}

/** A file's name as sent with it: at most 200 characters, cut between code points. */
export function nameOf(file: { name: string }, most = 200): string {
  return Array.from(file.name).slice(0, most).join("");
}

/** The most uploads the page sends at once (plan m5, "Who may call"). */
export const UPLOADS_AT_ONCE = 2;
/**
 * How often a run open on screen is asked for while its events come (plan m5, "Live
 * progress is polled"); each answer that brings no new event doubles the wait, up to
 * [`POLL_IDLE_MS`], so a step that runs for long is asked after about once a second.
 */
export const POLL_MS = 250;
export const POLL_IDLE_MS = 1000;
/** The longest a poll waits between two asks while the host answers 503. */
export const POLL_MAX_MS = 4000;

/** The wait before a start is sent again: 250 to 500 ms. */
export function retryPause(random: () => number = Math.random): number {
  return 250 + Math.floor(random() * 250);
}

/** How a poll is paced. */
export interface PollOptions {
  /**
   * Whether an answer that brought no new event doubles the wait (true, the default: a
   * run's events). False keeps every ask 250 ms after the last answer: what an install's
   * progress needs, which has no events to count.
   */
  backoff?: boolean;
  /** The last event the page has: the poll asks for those after it (0, the first ask, for all). */
  after?: number;
}

export interface ClientOptions {
  token: string | null;
  fetch?: typeof fetch;
  /** Makes and revokes `blob:` addresses; a test passes its own. */
  blobs?: { make: (blob: Blob) => string; revoke: (url: string) => void };
  /** Called once a call is refused 401, so the page can say to run `whizbang play` again. */
  onUnauthorized?: (error: ApiError) => void;
  /** Waits that many milliseconds; a test passes one that does not wait. */
  pause?: (ms: number) => Promise<void>;
}

export interface Client {
  /** Use another token from now on: one a later `#k=` in the address handed the page. */
  setToken(token: string | null): void;
  request<T>(method: string, path: string, body?: unknown): Promise<T>;
  hello(): Promise<Hello>;
  upload<T>(path: string, file: Blob): Promise<T>;
  /**
   * Start a run under one request id, made here unless given, and sent again with the same
   * id, 250 to 500 ms later, when the answer was lost on the way: no status, or a 2xx whose
   * body could not be read. A refusal is not retried: 409 says
   * the preparation is stale (prepare again, then start with a new id) or that the id
   * names another call; 429 says four runs are going.
   */
  start(call: RunStart, requestId?: string): Promise<Started & { requestId: string }>;
  /**
   * Ask with the events after the last the page has, until `next` says the run is done or
   * the poll is stopped: 250 ms after an answer that brought new events, and twice the last
   * wait, up to a second, after one that brought none (unless `options.backoff` is false,
   * when every ask is 250 ms after the last answer). A refusal (4xx) other than 429 stops
   * it; a 503 (the host stopping) or a 429 doubles the wait, up to 4 s; any other failure
   * keeps the pace.
   */
  poll<T>(path: (after: number) => string, next: (answer: T) => { after: number; done: boolean }, onError?: (error: ApiError) => void, options?: PollOptions): () => void;
  /** Prepare a call: readiness per choice, each need's bound, a handle when it is ready. */
  prepare(action: string, args: Record<string, unknown>): Promise<Prepared>;
  /**
   * Follow a run: the events after the last the page has, as [`Client.poll`] paces them,
   * until it ends; then [`Client.settled`].
   */
  pollRun(run: string, onAnswer: (answer: Polled) => void, onError?: (error: ApiError) => void, after?: number): () => void;
  /** Stop a run: the host answers "stopping" at once. */
  cancelRun(run: string): Promise<{ run: string; state: string }>;
  /** The runs this host started that are still going. */
  openRuns(): Promise<OpenRun[]>;
  /**
   * Quit (`POST /api/quit`): the host stops taking requests, cancels every run it started
   * and waits up to its grace for each to be accounted for, then exits (ADR 0041).
   */
  quit(): Promise<{ stopping: boolean }>;
  /** Send a picture's bytes with its file name; at most two at once, the rest queued. */
  uploadPicture(file: File): Promise<Picture>;
  /** The pictures the playground imported, newest first: at most `limit`, after the picture `after` names. */
  listPictures(limit?: number, after?: string): Promise<Picture[]>;
  /** The picture the playground kept under this identity, or null when it kept none. */
  pictureById(id: string): Promise<Picture | null>;
  /** A shape drawn on a picture, committed as a location: its identity. */
  commitLocation(picture: string, shape: DrawnShape): Promise<{ id: string }>;
  /**
   * An address the page can show bytes of the API from (`<img>` sends no token). At most
   * two are fetched at once, the rest queued, so of Chrome's six connections to the host at
   * least four stay free for polls, Stop and Quit while uploads run too. A fetch is shared by
   * everyone who asks for the same path, and aborted once every one of them has given up
   * (`signal`). Until that signal aborts, its address is held and never revoked; past
   * [`BLOBS_KEPT`] the oldest that nobody holds is revoked. A 429 is asked again after
   * its `Retry-After` ([`artifactRetryMs`]), the fetch keeping its place meanwhile.
   */
  blobUrl(path: string, signal?: AbortSignal): Promise<string>;
  /** The bytes a `GET` of the API answers, as they came: a report, a record, a download. */
  bytes(path: string): Promise<Blob>;
  /**
   * An artifact's bytes, as they came: a picture to save, a location's JSON (task B4a). It
   * takes one of the two places of [`Client.blobUrl`]'s fetches, waits out a 429 as they do,
   * and is not kept.
   */
  artifactBytes(path: string): Promise<Blob>;
  /** The bytes a `POST` of JSON answers, as they came: a chain's bundle (plan m7, task U2). */
  postBytes(path: string, body: unknown): Promise<Blob>;
  /**
   * Something the store's books hold may have changed: a run the page followed ended, or
   * the allowance was reset. Whoever listens (the top bar's allowance) reads it again.
   */
  settled(): void;
  /** Listen for [`Client.settled`]; the function returned stops listening. */
  onSettled(listener: () => void): () => void;
}

async function refusal(response: Response): Promise<ApiError> {
  let sentence = sentenceFor(response.status);
  let kind: string | undefined;
  try {
    const body = (await response.json()) as { error?: unknown; kind?: unknown };
    if (typeof body.error === "string" && body.error.length > 0 && response.status !== 401) sentence = body.error;
    if (typeof body.kind === "string") kind = body.kind;
  } catch {
    // No JSON body: the sentence for the status stands.
  }
  return new ApiError(response.status, sentence, kind, response.headers?.get?.("Retry-After") ?? undefined);
}

export function createClient(options: ClientOptions): Client {
  const call = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const pause = options.pause ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const uploads = new Limiter(UPLOADS_AT_ONCE);
  let token = options.token;
  const headers = (extra: Record<string, string>): Record<string, string> => {
    const all: Record<string, string> = { ...extra };
    if (token) all.Authorization = `Bearer ${token}`;
    return all;
  };
  const send = async <T>(method: string, path: string, body: BodyInit | undefined, type: string | undefined): Promise<T> => {
    let response: Response;
    try {
      response = await call(path, { method, headers: headers(type ? { "Content-Type": type } : {}), body, cache: "no-store", credentials: "omit", redirect: "error" });
    } catch {
      throw new ApiError(0, sentenceFor(0));
    }
    if (!response.ok) {
      const error = await refusal(response);
      if (error.status === 401) options.onUnauthorized?.(error);
      throw error;
    }
    if (response.status === 204) return undefined as T;
    try {
      return (await response.json()) as T;
    } catch {
      // The host answered, and the answer was lost on the way: as if no answer came.
      throw new ApiError(0, sentenceFor(0));
    }
  };
  const artifacts = new Limiter(ARTIFACTS_AT_ONCE);
  const made = options.blobs ?? { make: (blob: Blob) => URL.createObjectURL(blob), revoke: (url: string) => URL.revokeObjectURL(url) };
  /**
   * Each path's fetch: shared, and kept (newest last) once it has an address. `users`
   * counts those that asked with a signal and have not given up: while one waits, the
   * fetch goes on; while one holds the address (a mounted picture), it is not revoked.
   */
  interface Fetched {
    promise: Promise<string>;
    controller: AbortController;
    users: number;
    url?: string;
  }
  const blobs = new Map<string, Fetched>();
  /** Past [`BLOBS_KEPT`] addresses, the oldest that nobody holds are let go and revoked. */
  const prune = () => {
    const settled = [...blobs.entries()].filter(([, one]) => one.url !== undefined);
    let over = settled.length - BLOBS_KEPT;
    for (const [old, one] of settled) {
      if (over <= 0) break;
      if (one.users > 0) continue;
      blobs.delete(old);
      if (one.url) made.revoke(one.url);
      over -= 1;
    }
  };
  const keep = (path: string, entry: Fetched) => {
    blobs.delete(path);
    blobs.set(path, entry);
    prune();
  };
  /** One fetch of an artifact, sent again after a 429 while it holds its place. */
  const fetchArtifact = async (path: string, controller: AbortController): Promise<Response> => {
    const given = () => new ApiError(0, "The picture was not wanted any more.");
    for (let attempt = 1; ; attempt += 1) {
      if (controller.signal.aborted) throw given();
      let response: Response;
      try {
        response = await call(path, { method: "GET", headers: headers({}), cache: "no-store", credentials: "omit", redirect: "error", signal: controller.signal });
      } catch {
        throw controller.signal.aborted ? given() : new ApiError(0, sentenceFor(0));
      }
      if (response.status !== 429 || attempt >= ARTIFACT_TRIES) return response;
      await pause(artifactRetryMs(response.headers.get("Retry-After"), attempt));
    }
  };
  /** The bytes an API call answers, as they came, or its refusal. */
  const fetchBytes = async (method: string, path: string, body: unknown): Promise<Blob> => {
    let response: Response;
    const json = body === undefined ? undefined : JSON.stringify(body);
    try {
      response = await call(path, { method, headers: headers(json === undefined ? {} : { "Content-Type": "application/json" }), body: json, cache: "no-store", credentials: "omit", redirect: "error" });
    } catch {
      throw new ApiError(0, sentenceFor(0));
    }
    if (!response.ok) {
      const error = await refusal(response);
      if (error.status === 401) options.onUnauthorized?.(error);
      throw error;
    }
    return response.blob();
  };
  const listeners = new Set<() => void>();
  const client: Client = {
    settled: () => {
      for (const listener of [...listeners]) listener();
    },
    onSettled: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    setToken: (next) => {
      token = next;
    },
    request: <T>(method: string, path: string, body?: unknown) =>
      send<T>(method, path, body === undefined ? undefined : JSON.stringify(body), body === undefined ? undefined : "application/json"),
    hello: () => client.request<Hello>("GET", "/api/hello"),
    start: async (call: RunStart, requestId: string = newRequestId()) => {
      for (let attempt = 1; ; attempt += 1) {
        try {
          const started = await client.request<Started>("POST", "/api/runs", { ...call, request_id: requestId });
          return { ...started, requestId };
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 0 || attempt >= START_TRIES) throw error;
        }
        await pause(retryPause());
      }
    },
    // An upload the host is too busy for (it takes two at once, from every tab) is sent
    // again after its `Retry-After`, as an artifact is, keeping its place in the queue.
    upload: <T>(path: string, file: Blob) =>
      uploads.run(async () => {
        for (let attempt = 1; ; attempt += 1) {
          try {
            return await send<T>("POST", path, file, file.type || "application/octet-stream");
          } catch (error) {
            if (!(error instanceof ApiError) || error.status !== 429 || attempt >= ARTIFACT_TRIES) throw error;
            await pause(artifactRetryMs(error.retryAfter ?? null, attempt));
          }
        }
      }),
    prepare: (action, args) => client.request<Prepared>("POST", "/api/prepare", { action, arguments: args }),
    pollRun: (run, onAnswer, onError, after = 0) =>
      client.poll<Polled>(
        (after) => `/api/runs/${encodeURIComponent(run)}?after=${after}`,
        (answer) => {
          onAnswer(answer);
          const done = answer.state !== "running" && answer.state !== "stopping";
          if (done) client.settled();
          return { after: answer.next, done };
        },
        onError,
        { after },
      ),
    cancelRun: (run) => client.request("POST", `/api/runs/${encodeURIComponent(run)}/cancel`),
    openRuns: async () => {
      const answer = await client.request<{ runs?: OpenRun[] } | undefined>("GET", "/api/runs?open=1");
      return Array.isArray(answer?.runs) ? answer.runs : [];
    },
    quit: () => client.request<{ stopping: boolean }>("POST", "/api/quit"),
    uploadPicture: (file) => client.upload<Picture>(`/api/pictures?name=${encodeURIComponent(nameOf(file))}`, file),
    listPictures: async (limit = 48, after) => {
      const from = after ? `&after=${encodeURIComponent(after)}` : "";
      const answer = await client.request<{ pictures?: Picture[] } | undefined>("GET", `/api/pictures?limit=${limit}${from}`);
      return Array.isArray(answer?.pictures) ? answer.pictures : [];
    },
    pictureById: async (id) => {
      const answer = await client.request<{ pictures?: Picture[] } | undefined>("GET", `/api/pictures?id=${encodeURIComponent(id)}`);
      return (Array.isArray(answer?.pictures) ? answer.pictures : []).find((one) => one.id === id) ?? null;
    },
    commitLocation: (picture, shape) => client.request<{ id: string }>("POST", "/api/locations", { picture, shape }),
    bytes: (path) => fetchBytes("GET", path, undefined),
    artifactBytes: (path) =>
      artifacts.run(async () => {
        const response = await fetchArtifact(path, new AbortController());
        if (!response.ok) throw await refusal(response);
        return response.blob();
      }),
    postBytes: (path, body) => fetchBytes("POST", path, body),
    blobUrl: (path, signal) => {
      let entry = blobs.get(path);
      if (!entry) {
        const controller = new AbortController();
        const fresh: Fetched = { controller, users: 0, promise: Promise.resolve("") };
        fresh.promise = artifacts.run(async () => {
          const response = await fetchArtifact(path, controller);
          if (!response.ok) throw await refusal(response);
          const url = made.make(await response.blob());
          fresh.url = url;
          if (blobs.get(path) === fresh) keep(path, fresh);
          else made.revoke(url);
          return url;
        });
        fresh.promise.catch(() => {
          if (blobs.get(path) === fresh) blobs.delete(path);
        });
        blobs.set(path, fresh);
        entry = fresh;
      } else if (entry.url !== undefined) {
        keep(path, entry);
      }
      const shared = entry;
      // Asked with no signal, nobody holds the address: it may be revoked when it is old.
      if (!signal) return shared.promise;
      shared.users += 1;
      const release = () => {
        shared.users -= 1;
        if (shared.users > 0) return;
        if (shared.url === undefined) {
          shared.controller.abort();
          if (blobs.get(path) === shared) blobs.delete(path);
        } else prune();
      };
      return new Promise<string>((resolve, reject) => {
        const giveUp = () => {
          const waiting = shared.url === undefined;
          release();
          if (waiting) reject(new ApiError(0, "The picture was not wanted any more."));
        };
        if (signal.aborted) return giveUp();
        // The signal is the holder's: until it aborts (the picture unmounts), the address
        // is held, and not revoked.
        signal.addEventListener("abort", giveUp, { once: true });
        shared.promise.then(resolve, (error: unknown) => {
          signal.removeEventListener("abort", giveUp);
          if (shared.users > 0) shared.users -= 1;
          reject(error);
        });
      });
    },
    poll: <T>(path: (after: number) => string, next: (answer: T) => { after: number; done: boolean }, onError?: (error: ApiError) => void, options?: PollOptions) => {
      const backoff = options?.backoff !== false;
      let after = options?.after ?? 0;
      let stopped = false;
      let wait = POLL_MS;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const tick = async () => {
        if (stopped) return;
        try {
          const answer = await client.request<T>("GET", path(after));
          if (stopped) return;
          const said = next(answer);
          // New events: asked again soon. None: the wait doubles, up to once a second.
          wait = !backoff || said.after !== after ? POLL_MS : Math.min(POLL_IDLE_MS, wait * 2);
          after = said.after;
          if (said.done) return;
        } catch (error) {
          if (stopped) return;
          const refused = error instanceof ApiError ? error : new ApiError(0, sentenceFor(0));
          onError?.(refused);
          if (refused.status >= 400 && refused.status < 500 && refused.status !== 429) return;
          wait = refused.status === 503 || refused.status === 429 ? Math.min(POLL_MAX_MS, wait * 2) : Math.max(POLL_MS, wait);
        }
        timer = setTimeout(() => void tick(), wait);
      };
      void tick();
      return () => {
        stopped = true;
        if (timer !== undefined) clearTimeout(timer);
      };
    },
  };
  return client;
}

/** An artifact's identity as the host writes it. */
export const IDENTITY = /^sha256:[0-9a-f]{64}$/;

/**
 * Where a mask is shown over the image it lies on (finding O1-31): `on` is that image when
 * the page knows it; the host finds it otherwise.
 */
export function overlayPath(mask: string, on?: string | null): string {
  if (!IDENTITY.test(mask)) throw new Error("not an artifact identity");
  return on && IDENTITY.test(on) ? `/api/artifacts/${mask}/overlay?on=${on}` : `/api/artifacts/${mask}/overlay`;
}

/** Where the page reads an artifact's bytes, or its thumbnail at most `edge` pixels. */
export function artifactPath(id: string, edge?: number): string {
  if (!IDENTITY.test(id)) throw new Error("not an artifact identity");
  return edge === undefined ? `/api/artifacts/${id}` : `/api/artifacts/${id}/thumb?edge=${Math.round(edge)}`;
}
