// Bundles, a chain's steps and the replay of one run (plan mU, task B9a; frames D3.6, D3.8,
// D3.9), carried from ui/src/bundles.ts: the page's calls of the host's routes, made through
// the client's one request (which carries the token); what a bundle file says of itself,
// read in the page before anything is sent; a chain's place kept in the browser's storage;
// and the pure helpers the pages lay out. Every text in an answer was escaped by the host,
// and every text read from a file is untrusted: the pages put both in as text, never markup.
import { ApiError, IDENTITY, type Client } from "../../api/client";
import type { Draft, Store } from "../../api/drafts";
import { fits } from "../../components/RunDockCost";
import { bytes, middle } from "../../format";

/** An input of a bundle's step: the identity it took, or the earlier step's output. */
export interface StepInput {
  port: string;
  place: number;
  artifact: string | null;
  from: { step: number; port: string; place: number } | null;
}

/** A step of a bundle: its run, its task, and whether this build replays it, and why not. */
export interface BundleStep {
  step: number;
  run: string;
  action: string | null;
  title?: string | null;
  version: string | null;
  runs: number;
  replayable: boolean;
  why: string | null;
  inputs: StepInput[];
}

/** What a bundle holds and withholds, as the host shows one. */
export interface BundleSummary {
  digest: string;
  whizbang?: string;
  steps: BundleStep[];
  holds: { records: number; files: number };
  withheld: Array<{ run: string; what: string; why: string }>;
  /** After an import: whether it was new to the store. */
  imported?: boolean;
  bytes?: number;
  unreadable?: boolean;
}

/** What one run's bundle would hold, before it is written. */
export interface BundleAbout {
  run: string;
  action: string | null;
  about_bytes: number;
  runs: number;
  inputs: number;
  pictures: number;
  outputs: number;
  masks: number;
}

const run = (id: string) => `/api/runs/${encodeURIComponent(id)}`;

/** A digest the host may be asked about: one of its own form, never a path. */
function digestPath(digest: string): string {
  if (!IDENTITY.test(digest)) throw new ApiError(404, "That is not a bundle's digest.");
  return `/api/bundles/${digest}`;
}

export function bundleAbout(client: Client, id: string): Promise<BundleAbout> {
  return client.request<BundleAbout>("GET", `${run(id)}/bundle/about`);
}

export function bundleRun(client: Client, id: string): Promise<Blob> {
  return client.bytes(`${run(id)}/bundle`);
}

export function bundleChain(client: Client, runs: string[]): Promise<Blob> {
  return client.postBytes("/api/bundles/chain", { runs });
}

/** A chain's steps and their links, or the refusal the writer would give, without writing it. */
export function checkChain(client: Client, runs: string[]): Promise<BundleSummary> {
  return client.request<BundleSummary>("POST", "/api/bundles/chain", { runs, check: true });
}

/**
 * The run a bundle recorded for its step `step`, when this store holds that run's record; null
 * when the bundle names none there or the store does not keep it (a bundle from elsewhere).
 */
export async function recordedRunOf(client: Client, digest: string, step: number): Promise<string | null> {
  const recorded = (await showBundle(client, digest)).steps[step]?.run;
  if (typeof recorded !== "string" || recorded === "") return null;
  try {
    await client.request("GET", `${run(recorded)}/record`);
    return recorded;
  } catch {
    return null;
  }
}

/** The name a chain's bundle is saved under: by its first run. */
export function chainFileName(runs: readonly string[]): string {
  return `chain-${runs[0] ?? "runs"}.whizbang-bundle`;
}

/** The runs picked for a chain once `run` is pressed: picked again it leaves, and the order kept; past the limit nothing is added. */
export function pickInChain(picked: readonly string[], run: string): string[] {
  if (picked.includes(run)) return picked.filter((one) => one !== run);
  return picked.length >= CHAIN_LIMIT ? [...picked] : [...picked, run];
}

/** The most bytes of a bundle the host takes (ADR 0048). */
export const BUNDLE_LIMIT = 256 * 1024 * 1024;

/** Sends a bundle file as a tar, whatever type the browser gave it; one over the bound is refused here, unsent. */
export function importBundle(client: Client, file: Blob): Promise<BundleSummary> {
  if (file.size > BUNDLE_LIMIT) return Promise.reject(new ApiError(413, "A bundle is at most 256 MiB; this file is larger, and nothing was sent."));
  return client.upload<BundleSummary>("/api/bundles", new Blob([file], { type: "application/x-tar" }));
}

export async function listBundles(client: Client): Promise<BundleSummary[]> {
  const answer = await client.request<{ bundles?: BundleSummary[] } | undefined>("GET", "/api/bundles");
  return Array.isArray(answer?.bundles) ? answer.bundles : [];
}

export function showBundle(client: Client, digest: string): Promise<BundleSummary> {
  return client.request<BundleSummary>("GET", digestPath(digest));
}

export function deleteBundle(client: Client, digest: string): Promise<{ digest: string; deleted: boolean }> {
  return client.request("DELETE", digestPath(digest));
}

/** A linked input of a step, bound to the new run's output, beside the one recorded. */
export interface Binding {
  port: string;
  place: number;
  from: { step: number; port: string; place: number };
  run: string;
  now: string;
  recorded: string;
  differs: boolean;
}

/** What opening a step answers: its draft, or where the chain stops. */
export interface OpenedStep {
  task?: string;
  kit?: string | null;
  title?: string;
  values?: Record<string, unknown>;
  step: { index: number; of: number; run: string; action: string; title?: string | null };
  bindings: Binding[];
  stopped: { why: string; run?: string } | null;
  bundle?: string;
  /** The step a check's job is read from, and what its call held that no field shows. */
  job_of?: unknown;
  kept?: Record<string, unknown> | null;
}

export function openStep(client: Client, digest: string, step: number, runs: Array<string | null>): Promise<OpenedStep> {
  return client.request<OpenedStep>("POST", `${digestPath(digest)}/steps/${step}/open`, { runs });
}

/** What a step's draft sends when it is left as it is: what the record held that no field shows, its values, and a check's recorded job in place of its brief. */
export function callOfStep(opened: Pick<OpenedStep, "values" | "kept" | "job_of">): Record<string, unknown> {
  const call: Record<string, unknown> = { ...(opened.kept ?? {}), ...(opened.values ?? {}) };
  if (opened.job_of !== undefined && opened.job_of !== null) {
    delete call.brief;
    call.job_of = opened.job_of;
  }
  return call;
}

// ---- What a bundle file says of itself, read in the page before anything is sent. ----

/** The manifest's name, the first member of every bundle (ADR 0048). */
export const MANIFEST = "bundle.json";
/** The most bytes of a manifest. */
export const MANIFEST_LIMIT = 1 << 20;

/** What a file says it holds, from its manifest: words to show as text, never trusted. */
export interface Preview {
  name: string;
  size: number;
  whizbang: string | null;
  steps: Array<{ action: string | null; version: string | null; links: number }>;
  files: number;
  withheld: number;
}

const text = (value: unknown): string | null => (typeof value === "string" ? value : null);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/**
 * What a bundle file says it holds, read from the manifest its first member is: the steps,
 * their tasks and links, its files and what it withholds. Not a check: the host reads the
 * whole file, and decides whether each step replays, only once Import is pressed. A file
 * that does not start with a manifest is refused here, with why, and nothing is sent.
 */
export function previewOf(head: Uint8Array, name: string, size: number): Preview | { refused: string } {
  if (size > BUNDLE_LIMIT) return { refused: "A bundle is at most 256 MiB; this file is larger." };
  if (head.length < 512) return { refused: "This file is too short to be a bundle." };
  const decoder = new TextDecoder("utf-8", { fatal: false });
  const member = decoder.decode(head.subarray(0, 100)).replace(/\0.*$/s, "");
  if (member !== MANIFEST) return { refused: "This file does not start with a bundle's manifest, so it is no bundle this build reads." };
  const said = Number.parseInt(decoder.decode(head.subarray(124, 136)).replace(/[\0 ]/g, ""), 8);
  if (!Number.isFinite(said) || said <= 0 || said > MANIFEST_LIMIT || head.length < 512 + said) return { refused: "This bundle's manifest cannot be read." };
  let manifest: unknown;
  try {
    manifest = JSON.parse(decoder.decode(head.subarray(512, 512 + said)));
  } catch {
    return { refused: "This bundle's manifest cannot be read." };
  }
  if (typeof manifest !== "object" || manifest === null) return { refused: "This bundle's manifest cannot be read." };
  const held = manifest as Record<string, unknown>;
  const steps = list(held.steps).map((one) => {
    const step = (typeof one === "object" && one !== null ? one : {}) as Record<string, unknown>;
    const links = list(step.inputs).filter((input) => typeof input === "object" && input !== null && (input as Record<string, unknown>).from).length;
    return { action: text(step.action), version: text(step.version), links };
  });
  if (steps.length === 0) return { refused: "This bundle names no step." };
  return { name, size, whizbang: text(held.whizbang), steps, files: list(held.artifacts).length, withheld: list(held.withheld).length };
}

/** The bytes a preview reads: the first member's header and at most a manifest's bytes. */
export function previewBytes(file: Blob): Promise<Uint8Array> {
  return file
    .slice(0, 512 + MANIFEST_LIMIT)
    .arrayBuffer()
    .then((buffer) => new Uint8Array(buffer));
}

// ---- Words and sizes. ----

/** A size as written ("7.1 MB"), or as estimated before it is ("about 7.1 MB"). */
export function sizeWords(count: number, about = false): string {
  return `${about ? "about " : ""}${bytes(count)}`;
}

/** A bundle's name as a person reads it: a chain by its length, one run by its task. */
export function bundleName(summary: Pick<BundleSummary, "digest" | "steps">): string {
  const first = summary.steps[0];
  if (summary.steps.length > 1) return `A chain of ${summary.steps.length} steps`;
  return first?.title ?? first?.action ?? `Bundle ${middle(summary.digest, 18)}`;
}

/** The links a chain holds, in words: "1's image → 2's candidate". */
export function linksOf(summary: Pick<BundleSummary, "steps">): string[] {
  const links: string[] = [];
  for (const step of summary.steps) {
    for (const input of step.inputs) {
      if (input.from) links.push(`${input.from.step + 1}'s ${input.from.port} → ${step.step + 1}'s ${input.port}`);
    }
  }
  return links;
}

/** Each step's task title in a bundle's summary: its title, else its action. */
export function titlesOf(summary: Pick<BundleSummary, "steps">): Array<string | null> {
  return summary.steps.map((step) => step.title ?? step.action ?? null);
}

// ---- A chain's place (plan m7, "Guided chain replay"): which step, which runs, kept in
// the browser's storage under the old tree's key, so a chain started there goes on here.
// Closing the tab loses nothing of a run; a chain reopened is read again from its bundle. ----

export const CHAINS_KEY = "whizbang.chains";
/** The most chains kept: the oldest go first. */
export const CHAINS_LIMIT = 16;

export interface ChainPlace {
  digest: string;
  steps: number;
  /** The new run of each step, or none yet. */
  runs: Array<string | null>;
  /** The person stopped the chain. */
  stopped: boolean;
  at: number;
  /** Each step's task title, as the chain's page had them from the bundle. */
  titles?: Array<string | null>;
}

const RUN = /^[A-Za-z0-9_-]{1,128}$/;
/** The most steps a chain holds (the core's `BUNDLE_STEPS_LIMIT`). */
export const CHAIN_LIMIT = 16;

function isPlace(one: unknown): one is ChainPlace {
  if (typeof one !== "object" || one === null) return false;
  const place = one as Record<string, unknown>;
  return (
    typeof place.digest === "string" &&
    IDENTITY.test(place.digest) &&
    typeof place.steps === "number" &&
    Number.isInteger(place.steps) &&
    place.steps >= 1 &&
    place.steps <= CHAIN_LIMIT &&
    Array.isArray(place.runs) &&
    place.runs.length <= CHAIN_LIMIT &&
    place.runs.every((run) => run === null || (typeof run === "string" && RUN.test(run)))
  );
}

export function readChains(store: Store | null): ChainPlace[] {
  if (!store) return [];
  try {
    const raw = store.getItem(CHAINS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isPlace).map((one) => {
      const titled = Array.isArray(one.titles) && one.titles.every((title) => title === null || typeof title === "string");
      const { titles, ...rest } = one;
      return { ...rest, stopped: one.stopped === true, at: typeof one.at === "number" ? one.at : 0, ...(titled ? { titles } : {}) };
    });
  } catch {
    return [];
  }
}

export function chainOf(store: Store | null, digest: string): ChainPlace | null {
  return readChains(store).find((one) => one.digest === digest) ?? null;
}

export function saveChain(store: Store | null, place: ChainPlace): void {
  if (!store) return;
  try {
    const rest = readChains(store).filter((one) => one.digest !== place.digest);
    store.setItem(CHAINS_KEY, JSON.stringify([place, ...rest].slice(0, CHAINS_LIMIT)));
  } catch {
    // Full or refused: the chain's runs are in the store all the same.
  }
}

/** The chain a run was made for, and its step, when the page keeps one that names it. */
export function chainOfRun(store: Store | null, id: string): { place: ChainPlace; step: number } | null {
  for (const place of readChains(store)) {
    const step = place.runs.indexOf(id);
    if (step >= 0) return { place, step };
  }
  return null;
}

/** A chain's place with the run of one step, and the later steps' runs forgotten. */
export function withRun(place: ChainPlace, step: number, id: string, now: number): ChainPlace {
  const runs = place.runs.slice(0, step);
  while (runs.length < step) runs.push(null);
  runs.push(id);
  return { ...place, runs, stopped: false, at: now };
}

/** The step a chain is at: the first with no run, or none once every step ran. */
export function currentStep(place: Pick<ChainPlace, "runs" | "steps">): number | null {
  for (let at = 0; at < place.steps; at += 1) if (!place.runs[at]) return at;
  return null;
}

/** Each step's state, as the chain's list shows it. */
export type StepState = "ended" | "review" | "waiting" | "stopped" | "blocked";

export function stepStates(place: Pick<ChainPlace, "runs" | "steps" | "stopped">, blocked: boolean): StepState[] {
  const current = currentStep(place);
  return Array.from({ length: place.steps }, (_, at) => {
    if (place.runs[at]) return "ended";
    if (current === null || at < current) return "waiting";
    if (place.stopped) return "stopped";
    if (at === current) return blocked ? "blocked" : "review";
    return "waiting";
  });
}

/** What a chain's step carries in its draft: the bundle, the step, and its bindings, so the form runs it as that step. */
export interface ChainOfDraft {
  digest: string;
  step: number;
  of: number;
  bindings: Array<{ port: string; from: { step: number; port: string }; run: string; now: string; recorded: string; differs: boolean }>;
  titles?: Array<string | null>;
}

/** The draft a chain's step opens in its task's form, as the form keeps drafts. */
export function draftOfStep(opened: OpenedStep, digest: string, now: number, titles?: Array<string | null>): Draft & { chain: ChainOfDraft } {
  const pictures: Draft["pictures"] = {};
  const linked = new Map(opened.bindings.map((one) => [one.now, one]));
  for (const value of Object.values(opened.values ?? {})) {
    for (const one of Array.isArray(value) ? value : [value]) {
      if (typeof one !== "string" || !IDENTITY.test(one)) continue;
      const binding = linked.get(one);
      pictures[one] = { id: one, name: binding ? `step ${binding.from.step + 1}'s ${binding.from.port} · ${middle(one, 14)}` : `from the bundle · ${middle(one, 14)}` } as Draft["pictures"][string];
    }
  }
  return {
    kit: opened.kit ?? "",
    task: opened.task ?? opened.step.action,
    values: { ...(opened.values ?? {}) },
    pictures,
    at: now,
    ...(opened.job_of !== undefined && opened.job_of !== null ? { jobOf: opened.job_of } : {}),
    ...(opened.kept && Object.keys(opened.kept).length > 0 ? { kept: opened.kept } : {}),
    chain: {
      digest,
      step: opened.step.index,
      of: opened.step.of,
      bindings: opened.bindings.map((one) => ({ port: one.port, from: { step: one.from.step, port: one.from.port }, run: one.run, now: one.now, recorded: one.recorded, differs: one.differs })),
      ...(titles && titles.length > 0 ? { titles } : {}),
    },
  };
}

/** The chain a draft is a step of, when it carries one the page wrote. */
export function chainOfDraft(carried: Record<string, unknown>): ChainOfDraft | null {
  const chain = carried.chain as Partial<ChainOfDraft> | undefined;
  if (!chain || typeof chain.digest !== "string" || !IDENTITY.test(chain.digest) || typeof chain.step !== "number" || typeof chain.of !== "number") return null;
  return { digest: chain.digest, step: chain.step, of: chain.of, bindings: Array.isArray(chain.bindings) ? chain.bindings : [], ...(Array.isArray(chain.titles) ? { titles: chain.titles } : {}) };
}

// ---- The replay of one run (frame D3.8). ----

/** Starts a replay of a run: offline, or live under the cost the page showed (its preparation's handle). */
export function startReplay(client: Client, id: string, live: boolean, requestId: string, handle?: string): Promise<{ run: string; state?: string }> {
  return client.request("POST", `${run(id)}/replay`, live ? { live, request_id: requestId, handle } : { live, request_id: requestId });
}

/** One difference of a replay from the run it replays, by place. */
export interface Difference {
  place: string;
  what: string;
  original: string;
  replay: string;
}

/** A replay's report, once it has ended. */
export interface ReplayReport {
  replay: string;
  of: string;
  bundle: { digest: string; step: number } | null;
  mode: "offline" | "live";
  report: "reproduced" | "differs" | "diverged" | "unanswerable";
  differences: Difference[];
  more: number;
  stopped: { kind: string; capability: string; request: number; why: string } | null;
  settings: Difference[];
  spent_micros: number;
}

export function fetchReplayReport(client: Client, id: string): Promise<ReplayReport> {
  return client.request<ReplayReport>("GET", `${run(id)}/replay`);
}

/** A report's headline, as frame D3.8 says it. */
export function reportTitle(report: Pick<ReplayReport, "report" | "differences" | "more" | "stopped">): string {
  switch (report.report) {
    case "reproduced":
      return "Reproduced";
    case "differs": {
      const count = report.differences.length + report.more;
      return `Differs in ${count} ${count === 1 ? "place" : "places"}`;
    }
    case "diverged":
      return report.stopped ? `Diverged at ${report.stopped.capability} request ${report.stopped.request}` : "Diverged";
    case "unanswerable":
      return "Can't replay offline";
  }
}

/** What the record of a replayed run says of the run it replays (ADR 0049; `replayed`, `run/7`). */
export interface Replayed {
  run: string;
  bundle: { digest: string; step: number } | null;
  mode: "offline" | "live";
}

/** The record's `replayed`, when it holds one of its form. */
export function replayedOf(record: unknown): Replayed | null {
  const said = (record as { replayed?: unknown } | null)?.replayed as Partial<Replayed> | null | undefined;
  if (!said || typeof said.run !== "string" || (said.mode !== "offline" && said.mode !== "live")) return null;
  return { run: said.run, bundle: said.bundle ?? null, mode: said.mode };
}

/** A file the page hands the browser to keep. */
export function saveFile(blob: Blob, name: string): void {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 0);
}

/** The run a form started for a chain's step, kept as the chain's place, so its run page and the chain find it. */
export function keepStepRun(store: Store | null, chain: ChainOfDraft, id: string, now: number): void {
  const place = chainOf(store, chain.digest) ?? { digest: chain.digest, steps: chain.of, runs: [], stopped: false, at: now, ...(chain.titles ? { titles: chain.titles } : {}) };
  saveChain(store, withRun(place, chain.step, id, now));
}

// ---- Whether a paid start may go: its cost reviewed and bounded, and within what is left. ----

/** What is left of the allowance, as the page has read it: still reading, unreadable, or read (no allowance set: null). */
export type Left = { state: "reading" } | { state: "failed" } | { state: "read"; left: number | null };

/** What `GET /api/spend` answered, as a `Left`. */
export function leftOf(answer: { allowance: number | null; left: number } | null | undefined): Left {
  return { state: "read", left: answer && answer.allowance !== null ? answer.left : null };
}

/**
 * Why a start that may spend (a live replay, a chain's step) cannot go, or null when it can:
 * its cost reviewed and ready, its worst case bounded, what is left of the allowance read,
 * and the worst case within it. Nothing is enabled before each of them is known (D4.05).
 */
export function whyNotStart(plan: { ready: boolean; handle?: string | null; bound?: number; why?: string | null } | null, problem: string | null, left: Left, words: { reviewing: string; noReview: string; notReady: string; noBound: string; noLeft: string; over: (cost: number, left: number) => string }): string | null {
  if (problem) return words.noReview;
  if (!plan) return words.reviewing;
  if (!plan.ready || !plan.handle) return plan.why ?? words.notReady;
  if (typeof plan.bound !== "number" || !Number.isFinite(plan.bound) || plan.bound < 0) return words.noBound;
  if (left.state === "reading") return words.reviewing;
  if (left.state === "failed") return words.noLeft;
  if (plan.bound > 0 && left.left !== null && !fits(plan.bound, left.left)) return words.over(plan.bound, left.left);
  return null;
}
