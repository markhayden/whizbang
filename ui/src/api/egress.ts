// Where pictures go, as the host answers it (plan mU, tasks B0b and B8; ADR 0041,
// `0041/b0b.md`): the recipients of the config's list, a review of one, and the approval or
// revoke that review binds. The page never names a recipient by text: it asks for a review
// by the key the list gave, and confirms by the review's id alone, so an approval sets the
// classes the host reviewed and nothing the page sends. Each answer is read defensively: a
// field of another type is as if absent. The account is only ever the host's shown form.
import type { DataClass } from "../components/Recipients";
import type { Client } from "./client";

export const CLASSES: readonly DataClass[] = ["source_images", "derived_images", "prompts", "evidence"];

/** A backend that sends to a recipient, and what it would send at most (none when it was not made). */
export interface Sender {
  capability: string;
  backend: string;
  sends: DataClass[] | null;
}

/** A recipient as the host shows it: its origin, its account cut as the engine prints it, its upstreams. */
export interface Shown {
  origin: string;
  account: string | null;
  upstreams: string[];
}

export interface Row extends Shown {
  key: string;
  approved: DataClass[];
  /** The config's table for it, when one names it. */
  table: { name: string; upstreams: string[]; classes: DataClass[] } | null;
  senders: Sender[];
}

export interface Going {
  run: string;
  action: string;
}

export interface Listed {
  recipients: Row[];
  going: Going[];
}

export interface Review {
  id: string;
  recipient: Shown;
  /** The classes an approval sets: what its backends would send, with what is approved already. */
  classes: DataClass[];
  table: Row["table"];
  /** The config's table names other upstreams, which an approval replaces. */
  replaces: boolean;
  senders: Sender[];
  going: Going[];
}

export interface Saved {
  saved: "approved" | "revoked";
  said: string;
  going: Going[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null => (typeof value === "string" ? value : null);
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((one): one is string => typeof one === "string") : []);
const classes = (value: unknown): DataClass[] => texts(value).filter((one): one is DataClass => (CLASSES as readonly string[]).includes(one));

function shown(value: unknown): Shown {
  const row = isObject(value) ? value : {};
  return { origin: text(row.origin) ?? "", account: text(row.account), upstreams: texts(row.upstreams) };
}

function table(value: unknown): Row["table"] {
  if (!isObject(value) || typeof value.name !== "string") return null;
  return { name: value.name, upstreams: texts(value.upstreams), classes: classes(value.classes) };
}

function senders(value: unknown): Sender[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((one) =>
    isObject(one) && typeof one.capability === "string" && typeof one.backend === "string"
      ? [{ capability: one.capability, backend: one.backend, sends: Array.isArray(one.sends) ? classes(one.sends) : null }]
      : [],
  );
}

function going(value: unknown): Going[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((one) => (isObject(one) && typeof one.run === "string" ? [{ run: one.run, action: text(one.action) ?? "" }] : []));
}

export function listedOf(answer: unknown): Listed {
  const said = isObject(answer) ? answer : {};
  const rows = Array.isArray(said.recipients) ? said.recipients : [];
  return {
    recipients: rows.flatMap((row) =>
      isObject(row) && typeof row.key === "string" ? [{ ...shown(row), key: row.key, approved: classes(row.approved), table: table(row.table), senders: senders(row.senders) }] : [],
    ),
    going: going(said.runs_going),
  };
}

export function reviewOf(answer: unknown): Review | null {
  if (!isObject(answer) || typeof answer.review !== "string") return null;
  return {
    id: answer.review,
    recipient: shown(answer.recipient),
    classes: classes(answer.classes),
    table: table(answer.table),
    replaces: answer.replaces_upstreams === true,
    senders: senders(answer.senders),
    going: going(answer.runs_going),
  };
}

export function savedOf(answer: unknown): Saved {
  const said = isObject(answer) ? answer : {};
  return { saved: said.saved === "revoked" ? "revoked" : "approved", said: text(said.said) ?? "", going: going(said.runs_going) };
}

/** What the backends that send to a recipient would send, together. */
export function wanted(row: Pick<Row, "senders">): DataClass[] {
  const all = new Set(row.senders.flatMap((sender) => sender.sends ?? []));
  return CLASSES.filter((one) => all.has(one));
}

/** What the backends ask for that the config does not approve: what Approve… is for. */
export function asking(row: Pick<Row, "senders" | "approved">): DataClass[] {
  return wanted(row).filter((one) => !row.approved.includes(one));
}

/** The recipient's name as a person reads it: its table's, else its origin's host. */
export function nameOf(row: Pick<Row, "table" | "origin">): string {
  if (row.table) return row.table.name;
  try {
    return new URL(row.origin).host || row.origin;
  } catch {
    return row.origin;
  }
}

/** The recipient a backend sends to, in the list. */
export function rowOfBackend(listed: Listed, capability: string, backend: string): Row | undefined {
  return listed.recipients.find((row) => row.senders.some((sender) => sender.capability === capability && sender.backend === backend));
}

/**
 * How the recipient a backend sends to is approved for what that backend declares it sends:
 * every class (`all`), some (`part`: a call that sends another is refused before it sends,
 * as preparation and admission say), none, or not known: no list yet (`checking`), a list
 * that could not be read, a backend it names no recipient for, or one whose classes it does
 * not know (`unknown`). Never `all` without the list saying so.
 */
export function approvalOf(listed: Listed | null, unread: boolean, capability: string, backend: string): "all" | "part" | "none" | "checking" | "unknown" {
  if (unread) return "unknown";
  if (!listed) return "checking";
  const row = rowOfBackend(listed, capability, backend);
  const sends = row?.senders.find((sender) => sender.capability === capability && sender.backend === backend)?.sends;
  if (!row || !sends) return "unknown";
  // Admission lets a backend that sends no class reach a recipient approved for something
  // (`may_receive` needs a non-empty approval), so an empty send set is `all` only then.
  if (sends.length === 0) return row.approved.length > 0 ? "all" : "none";
  const approved = sends.filter((one) => row.approved.includes(one));
  if (approved.length === sends.length) return "all";
  return approved.length === 0 ? "none" : "part";
}

export const listEgress = (client: Client) => client.request<unknown>("GET", "/api/egress").then(listedOf);

export async function reviewEgress(client: Client, key: string): Promise<Review> {
  const review = reviewOf(await client.request<unknown>("POST", "/api/egress/review", { recipient: key }));
  if (!review) throw new Error("the host gave no review");
  return review;
}

/** The approval or the revoke a review binds: its id alone, never the classes. */
export const confirmEgress = (client: Client, change: "approve" | "revoke", review: string) => client.request<unknown>("POST", `/api/egress/${change}`, { review }).then(savedOf);
