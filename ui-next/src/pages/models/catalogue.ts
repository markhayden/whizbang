// What Models reads and asks of the host (plan mU, task B8; carried from
// ui/src/screens/models/catalogue.ts, plan m5's task M1; ADR 0041, "Routes"): the catalogue's
// models with an install's progress in bytes (task B0f), Get, Cancel and Remove; each backend
// the config offers and whether its key is set (never the key); and the allowance with the
// owner's reset. Each answer is read defensively: a field of another type is as if absent.
import type { Client } from "../../api/client";
import { COPY } from "../../copy/glossary";
import { bytes, dollars } from "../../format";

/** One model of the catalogue, as `GET /api/models` lists it. */
export interface ModelInfo {
  name: string;
  title?: string;
  licence?: string;
  bytes?: number;
  files?: number;
  /** `installed`, `not_installed`, `damaged`, `out_of_date`, `being_removed`, … */
  state?: string;
  why?: string;
  /** While an install runs: the files it has staged, and the bytes it has taken in (B0f). */
  files_done?: number | null;
  bytes_done?: number | null;
  /** `none`, or why the download's sign-in is missing: `not_named`, `not_set`, `not_here`. */
  sign_in?: string;
  /** This host's install of it: `installing` or `stopping`. */
  install?: string;
  /** How this host's last install of it ended: `installed`, `cancelled`, `detached` or `failed`. */
  last?: { ended: string; why?: string | null };
}

/** One backend the config offers, as `GET /api/backends` lists it. */
export interface BackendInfo {
  capability: string;
  name: string;
  kind?: string;
  model?: string | null;
  default?: boolean;
  local?: boolean;
  /** `key_set`, `no_key`, `not_set_up`, `no_key_needed` or `local`. */
  access?: string;
  price?: { kind: "free" | "at_most" | "about"; usd?: number | null } | null;
}

interface Summed {
  usd: number;
  stopped?: boolean;
}

/** The allowance, as `GET /api/spend` answers it. */
export interface Spend {
  epoch: number;
  allowance: number | null;
  since_ms: number | null;
  counted: { exactly: boolean; sum: Summed };
  charged?: Summed;
  held?: Summed;
  left: number;
  call_cap: number | null;
  config: string | null;
}

/** A row's state: what its badge says and the one action it offers. */
export type ModelState =
  | { kind: "ready" }
  | { kind: "get" }
  | { kind: "installing"; done: number; of: number; unit: "bytes" | "files" }
  | { kind: "damaged" }
  | { kind: "key-set" }
  | { kind: "no-key" }
  | { kind: "not-set-up" };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The models of an answer: only rows that name themselves. */
export function modelsOf(answer: unknown): ModelInfo[] {
  if (!isObject(answer) || !Array.isArray(answer.models)) return [];
  return answer.models.filter((row): row is ModelInfo => isObject(row) && typeof row.name === "string");
}

export function backendsOf(answer: unknown): BackendInfo[] {
  if (!isObject(answer) || !Array.isArray(answer.backends)) return [];
  return answer.backends.filter((row): row is BackendInfo => isObject(row) && typeof row.name === "string" && typeof row.capability === "string");
}

export function spendOf(answer: unknown): Spend | null {
  if (!isObject(answer) || typeof answer.epoch !== "number" || !isObject(answer.counted)) return null;
  return answer as unknown as Spend;
}

/** Whether this host's own install of the model goes: the one Cancel stops. */
export function cancellable(model: ModelInfo): boolean {
  return model.install === "installing";
}

/** Whether an install goes for this model, here or by another whizbang. */
export function installing(model: ModelInfo): boolean {
  return model.install === "installing" || model.install === "stopping" || typeof model.files_done === "number";
}

/** The row's state: an install counts bytes of bytes when the host gives them, else files. */
export function stateOf(model: ModelInfo): ModelState {
  if (installing(model)) {
    if (typeof model.bytes_done === "number" && typeof model.bytes === "number" && model.bytes > 0) return { kind: "installing", done: model.bytes_done, of: model.bytes, unit: "bytes" };
    return { kind: "installing", done: model.files_done ?? 0, of: model.files ?? 0, unit: "files" };
  }
  switch (model.state) {
    case "installed":
      return { kind: "ready" };
    case "damaged":
      return { kind: "damaged" };
    case "not_installed":
    case "out_of_date":
      return model.sign_in && model.sign_in !== "none" ? { kind: "not-set-up" } : { kind: "get" };
    default:
      return { kind: "not-set-up" };
  }
}

/** How far an install is, in words: "600 B of 5.6 KB", or "1 of 3 files". */
export function progressWords(state: Extract<ModelState, { kind: "installing" }>): string {
  return state.unit === "bytes" ? COPY.models.progress(bytes(state.done), bytes(state.of)) : COPY.models.files(state.done, state.of);
}

/** What a model's row says under its name: its title, what uses it, then why it is as it is. */
export function lineOf(model: ModelInfo, usedBy: string[]): string {
  const words = COPY.models;
  const parts: string[] = [];
  if (model.title) parts.push(model.title);
  if (usedBy.length > 0) parts.push(words.usedBy(usedBy.join(", ")));
  if (installing(model)) {
    parts.push(model.install === "stopping" ? words.stopping : model.install === "installing" ? words.installing : words.theirs);
  } else if (model.sign_in && words.signIn[model.sign_in]) {
    parts.push(words.signIn[model.sign_in]!);
  } else if (model.state && model.state !== "installed" && model.state !== "not_installed" && model.why) {
    parts.push(model.why);
  }
  if (!installing(model) && model.last && model.last.ended !== "installed" && model.last.why) parts.push(model.last.why);
  return parts.join(" · ");
}

/**
 * How a backend's recipient is approved for what the backend declares it sends: `all`,
 * `part` (a call that sends the rest is refused before it sends), `none`, `local` (it sends
 * nowhere), or, failing closed, `checking` while the list is read and `unknown` when it cannot
 * be read or names no recipient for the backend (src/api/egress.ts, `approvalOf`).
 */
export type Approval = "all" | "part" | "none" | "local" | "checking" | "unknown";

/** A backend's key, as its row says it: KEY SET, NO KEY, NOT SET UP, or ready with none needed. */
export function backendState(backend: BackendInfo): ModelState {
  switch (backend.access) {
    case "key_set":
      return { kind: "key-set" };
    case "no_key":
      return { kind: "no-key" };
    case "no_key_needed":
    case "local":
      return { kind: "ready" };
    default:
      return { kind: "not-set-up" };
  }
}

/** What a backend's row says: its capability and its price, as the backend states it. */
export function backendLine(backend: BackendInfo): string {
  const words = COPY.models;
  const parts = [backend.default ? words.theDefault(backend.capability) : backend.capability];
  if (backend.model) parts.push(backend.model);
  const price = backend.price;
  if (price?.kind === "free") parts.push(words.free);
  else if (price && typeof price.usd === "number") parts.push(words.price(price.kind === "about", dollars(price.usd)));
  return parts.join(" · ");
}

/** A date as the allowance says it: `2026-11-02`. */
export function dayOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Whether text is an allowance the host takes: dollars, with at most six digits after a point. */
export function isAllowance(text: string): boolean {
  return /^\d+(\.\d{1,6})?$/.test(text);
}

export const listModels = (client: Client) => client.request<unknown>("GET", "/api/models").then(modelsOf);
export const listBackends = (client: Client) => client.request<unknown>("GET", "/api/backends").then(backendsOf);
export const readSpend = (client: Client) => client.request<unknown>("GET", "/api/spend").then(spendOf);
export const getModel = (client: Client, name: string) => client.request<{ attached: boolean }>("POST", `/api/models/${encodeURIComponent(name)}/get`);
export const cancelInstall = (client: Client, name: string) => client.request("POST", `/api/models/${encodeURIComponent(name)}/cancel`);
export const removeModel = (client: Client, name: string) => client.request("DELETE", `/api/models/${encodeURIComponent(name)}`);
/** The owner's reset: the amount as typed, and the word as typed, which the host checks again. */
export const resetAllowance = (client: Client, allowance: string, confirm: string) =>
  client.request<{ allowance: number; epoch: number }>("POST", "/api/spend/reset", { allowance, confirm });
