// What picking inputs reads from and sends to the host (plan mU, task B2b; frame D6.2): a
// picture uploaded as flat or as a 360° panorama (task H2's `projection`), a grey mask
// dropped onto a stored picture (H2's `POST /api/masks`), the earlier runs' outputs of one
// artifact type a binding picker offers (history's `output`), and a run's call, which
// carry's crop reads its corner from. Every text in an answer was escaped by the host; the
// page puts it in as text.
import { nameOf, type Client } from "./client";
import type { Picture } from "./types";

export type Projection = "flat" | "equirectangular";

/** What `POST /api/pictures` answers: the picture, as the host stored it. */
export interface Uploaded extends Picture {
  /** Said when a picture two to one was kept flat for want of a word. */
  note?: string | null;
}

/** A picture's bytes with its file name, and its projection when the person said it. */
export function uploadAs(client: Client, file: File, projection?: Projection): Promise<Uploaded> {
  const as = projection ? `&projection=${projection}` : "";
  return client.upload<Uploaded>(`/api/pictures?name=${encodeURIComponent(nameOf(file))}${as}`, file);
}

/** What `POST /api/masks` answers: the mask, bound to the picture it was dropped onto. */
export interface DroppedMask {
  id: string;
  type: "mask";
  onto: string;
  /** The file's name, escaped by the host. */
  name: string;
  width: number;
  height: number;
}

/** A grey picture dropped onto a stored picture, kept as a mask on it. */
export function dropMask(client: Client, file: File, onto: string): Promise<DroppedMask> {
  return client.upload<DroppedMask>(`/api/masks?onto=${encodeURIComponent(onto)}&name=${encodeURIComponent(nameOf(file))}`, file);
}

/** A run as history lists it: what it was asked, its result, and what it made. */
export interface ListedRun {
  run: string;
  action: string;
  title?: string | null;
  words?: string[];
  pictures?: string[];
  result?: string;
  at_ms?: number | null;
  /** The first picture it was given. */
  thumb?: string | null;
  outputs?: Array<{ port: string; type: string; id: string }>;
}

export interface RunsPage {
  runs: ListedRun[];
  more: boolean;
}

/** The most runs a binding picker asks for at once. */
export const OUTPUTS_PAGE = 20;

/**
 * The runs that made an output of this type, newest first, a page at a time (after the run
 * `before` names), and of one action when `action` is given.
 */
export async function listOutputs(client: Client, type: string, before?: string, action?: string): Promise<RunsPage> {
  const of = action ? `&action=${encodeURIComponent(action)}` : "";
  const from = before ? `&before=${encodeURIComponent(before)}` : "";
  const answer = await client.request<Partial<RunsPage> | undefined>("GET", `/api/runs?output=${encodeURIComponent(type)}${of}&limit=${OUTPUTS_PAGE}${from}`);
  return { runs: Array.isArray(answer?.runs) ? answer.runs : [], more: answer?.more === true };
}

/** A run's call as its record keeps it: its action, and each argument and input by its name. */
export async function callOfRun(client: Client, run: string): Promise<{ action: string | null; arguments: Record<string, unknown> }> {
  type Named = { name?: string; port?: string; value?: unknown; id?: string };
  const answer = await client.request<{ action?: string | null; arguments?: Named[]; inputs?: Named[] } | undefined>("GET", `/api/runs/${encodeURIComponent(run)}/record`);
  const args: Record<string, unknown> = {};
  for (const one of Array.isArray(answer?.arguments) ? answer.arguments : []) if (typeof one?.name === "string") args[one.name] = one.value;
  for (const one of Array.isArray(answer?.inputs) ? answer.inputs : []) if (typeof one?.port === "string" && typeof one.id === "string" && !(one.port in args)) args[one.port] = one.id;
  return { action: answer?.action ?? null, arguments: args };
}
