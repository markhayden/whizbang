// What the task form makes of a task, a preparation and what a person typed (frame 01,
// D4.05, D4.06; plan mU, task B2a). Pure, so each part is tested alone (form.test.ts); the
// page only lays out what these return. Carried from ui/src/form.ts (plan m5, task W1) and
// held to the new kinds of readiness: a recipient not approved (task B0a) and a choice
// refused on its own.
import type { HelloBackend, Hello, Prepared, Task, TaskField } from "../../api/types";
import { backendsOf, tasksOf } from "../../api/types";
import { COPY } from "../../copy/glossary";

/** What a person has given a task, by field name: text, a number, a choice, an id or ids. */
export type Values = Record<string, unknown>;

/** Why a choice is or is not ready, as the host says it, and "checking" before it has. */
export type ReadinessKind =
  | "ready"
  | "no_key"
  | "not_installed"
  | "out_of_date"
  | "damaged"
  | "not_in_catalogue"
  | "not_for_this_platform"
  | "not_approved"
  | "refused"
  | "other"
  | "checking";

const KINDS: ReadonlySet<string> = new Set(["no_key", "not_installed", "out_of_date", "damaged", "not_in_catalogue", "not_for_this_platform", "not_approved", "refused", "other"]);

export interface Choice {
  value: string;
  label: string;
  readiness: ReadinessKind;
  /** The size of what Get would fetch, in bytes, for a choice that is not installed. */
  size?: number;
  /** The host's words for why it is not ready. */
  why?: string;
  /** For a choice not approved: the classes it would be sent that it may not receive. */
  classes?: string[];
}

function readiness(kind: string | null | undefined, ready: boolean): ReadinessKind {
  if (ready) return "ready";
  return kind && KINDS.has(kind) ? (kind as ReadinessKind) : "other";
}

/** The words and tone a choice's readiness shows at its row's end. */
export function readinessMark(kind: ReadinessKind, size?: number): { text: string; tone: "pass" | "lacquer" | "volt" | "muted" } {
  const words = COPY.form.readiness;
  switch (kind) {
    case "ready":
      return { text: words.ready, tone: "pass" };
    case "no_key":
      return { text: words.noKey, tone: "lacquer" };
    case "not_approved":
      return { text: words.notApproved, tone: "lacquer" };
    case "not_installed":
      return { text: words.get(size), tone: "volt" };
    case "out_of_date":
      return { text: words.update(size), tone: "volt" };
    case "damaged":
      return { text: words.damaged, tone: "lacquer" };
    case "checking":
      return { text: words.checking, tone: "muted" };
    default:
      return { text: words.notReady, tone: "muted" };
  }
}

/** A field's label: the host's, or its name in words. */
export function labelOf(field: TaskField): string {
  if (field.label) return field.label;
  const words = field.name.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The fields of a task, as the host gave them: never anything but an array. */
export function fieldsOf(task: Task | undefined): TaskField[] {
  return Array.isArray(task?.fields) ? task.fields : [];
}

/** Whether a value says something: text that is not blank, a list that is not empty. */
export function given(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

/**
 * Whether an artifact field takes a list of identities (select's and carry's masks), not
 * one: the host gives such a port its count (finding O1-47).
 */
export function takesList(field: TaskField): boolean {
  return (field.kind === "artifact" || field.kind === "pictures") && field.count != null && field.count.max !== 1;
}

/** The identities a value gives, in order: one alone, or each of a list. */
export function idsOf(value: unknown): string[] {
  if (typeof value === "string") return value.trim() === "" ? [] : [value];
  return Array.isArray(value) ? value.filter((one): one is string => typeof one === "string") : [];
}

/**
 * The call's arguments: each field that says something, by its name; nothing else. A field
 * that takes a list of identities is sent a list, even when a draft gave it one alone.
 */
export function argumentsOf(task: Task | undefined, values: Values): Record<string, unknown> {
  const args: Record<string, unknown> = {};
  for (const field of fieldsOf(task)) {
    const value = values[field.name];
    if (!given(value)) continue;
    if (takesList(field)) args[field.name] = idsOf(value);
    else args[field.name] = typeof value === "string" ? value.trim() : value;
  }
  return args;
}

/** The labels of the required fields that say nothing yet. */
export function unfilled(task: Task | undefined, values: Values): string[] {
  return fieldsOf(task)
    .filter((field) => field.required && !given(values[field.name]))
    .map(labelOf);
}

/**
 * What a field shows when the person has said nothing: the value a choice, a yes-or-no, a
 * small whole number or a backend is shown with. The form seeds its values with these
 * ([`seeded`]), so what is shown is what is sent to prepare. None for a field that shows
 * nothing selected (text, a number field, a picture).
 */
export function displayed(field: TaskField, value: unknown, backends: HelloBackend[]): unknown {
  switch (field.kind) {
    case "choice": {
      if (typeof value === "string") return value;
      const choices = Array.isArray(field.choices) ? field.choices : [];
      return typeof field.default === "string" ? field.default : choices[0];
    }
    case "boolean":
      return typeof value === "boolean" ? value : field.default === true;
    case "integer": {
      if (typeof value === "number") return value;
      const { min, max } = field;
      if (typeof min !== "number" || typeof max !== "number" || max - min > 8) return undefined;
      return typeof field.default === "number" ? field.default : min;
    }
    case "backend":
      return typeof value === "string" ? value : (defaultChoice(field, backends) ?? undefined);
    default:
      return value;
  }
}

/** The values with each field that shows something it was not given set to what it shows. */
export function seeded(task: Task | undefined, values: Values, backends: HelloBackend[]): Values {
  const next: Values = { ...values };
  let changed = false;
  for (const field of fieldsOf(task)) {
    if (field.name in values) continue;
    const shown = displayed(field, undefined, backends);
    if (shown === undefined || shown === null) continue;
    next[field.name] = shown;
    changed = true;
  }
  return changed ? next : values;
}

/** Whether a whole number's field is a stepper: a range of at most nine. */
export function stepped(field: TaskField): boolean {
  return field.kind === "integer" && typeof field.min === "number" && typeof field.max === "number" && field.max - field.min <= 8;
}

/**
 * What a number field says of what was typed into it, in its own words, or null when it
 * takes it: a value it refuses is never sent, so what runs is what is shown (O1-06, O1-33).
 */
export function fieldError(field: TaskField, typed: string): string | null {
  const words = COPY.form.error;
  const text = typed.trim();
  if (text === "") return field.required ? words.needed : null;
  const value = Number(text);
  if (!Number.isFinite(value) || !/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(text)) return words.number;
  if (field.kind === "integer" && !Number.isInteger(value)) return words.whole;
  if (typeof field.min === "number" && value < field.min) return words.least(field.min);
  if (typeof field.max === "number" && value > field.max) return words.most(field.max);
  return null;
}

/** The backends hello lists for one capability. */
export function backendsFor(capability: string | null | undefined, backends: HelloBackend[]): HelloBackend[] {
  return backends.filter((backend) => backend.capability === capability);
}

/** The prepared choice as the host gives it, with what it says of a recipient. */
type PreparedChoice = NonNullable<Prepared["choices"]>[string][number] & { classes?: string[] | null };

/**
 * The choices of a backend field: from its own preparations when there are any, else
 * hello's readiness, until the first preparation answers. Hello's readiness is read
 * without a probe: a backend it says is ready, or names a reason for (no key, not
 * installed), is shown so; one it says nothing certain of is "checking", never "not
 * ready" before anything has said so: until the first preparation has settled (`settled`),
 * answered or failed, after which it is not ready.
 */
export function choicesFor(field: TaskField, prepared: Prepared | null, backends: HelloBackend[], settled = false): Choice[] {
  const sizes = new Map(backends.map((backend) => [`${backend.capability}:${backend.name}`, backend.size ?? undefined]));
  const own = prepared?.choices?.[field.name] as PreparedChoice[] | undefined;
  if (Array.isArray(own) && own.length > 0) {
    return own.map((choice) => ({
      value: choice.value,
      label: choice.value,
      readiness: readiness(choice.kind, choice.ready),
      size: choice.size ?? sizes.get(`${field.capability}:${choice.value}`),
      why: choice.why ?? undefined,
      ...(Array.isArray(choice.classes) ? { classes: choice.classes } : {}),
    }));
  }
  return backendsFor(field.capability, backends).map((backend) => {
    const said = readiness(backend.missing, backend.ready === true);
    return {
      value: backend.name,
      label: backend.model ? `${backend.name} · ${backend.model}` : backend.name,
      readiness: said === "other" && !settled ? "checking" : said,
      size: backend.size ?? undefined,
      why: backend.why,
    };
  });
}

/** The backend a call uses for a field that names none: the config's default. */
export function defaultChoice(field: TaskField, backends: HelloBackend[]): string | null {
  const of = backendsFor(field.capability, backends);
  return (of.find((backend) => backend.default) ?? of[0])?.name ?? null;
}

/** One need of a preparation, as the run dock lays it out. */
export interface PlanNeed {
  capability: string;
  backend: string;
  model?: string;
  /** How many requests the call may send to it. */
  requests: number;
  /** The bound of one request, in US dollars; 0 for free local work. */
  each: number;
  /** The bound of all of them. */
  total: number;
  local?: boolean;
  /** False when its backend is not ready: then it is neither local nor free. */
  ready?: boolean;
  /** Why not, in words. */
  why?: string;
}

/** The run dock's lines from a preparation's needs. */
export function planNeeds(prepared: Prepared | null, backends: HelloBackend[] = []): PlanNeed[] {
  const needs = Array.isArray(prepared?.needs) ? prepared.needs : [];
  // The host names the config's backend the preparation resolved; only an answer that
  // names none falls back to the capability's default.
  const named = (capability: string, backend: string | null | undefined): string => {
    if (backend) return backend;
    const of = backendsFor(capability, backends);
    return (of.find((one) => one.default) ?? of[0])?.name ?? "";
  };
  return needs.map((need) => ({
    capability: need.capability,
    backend: named(need.capability, need.backend),
    model: need.model ?? undefined,
    requests: need.requests,
    each: need.each,
    total: need.bound,
    local: need.local,
    ...(need.ready === false ? { ready: false, why: need.why ?? undefined } : {}),
  }));
}

/** What a paid run buys, for the cost review: "1 fill", "3 fills, 48 judge calls". */
export function boughtWords(needs: PlanNeed[]): string {
  return needs
    .filter((need) => need.ready !== false && !need.local && need.each > 0)
    .map((need) => COPY.form.bought(need.capability, need.requests))
    .join(", ");
}

/** What else holds Run, beside the values and their preparation (finding O1-33). */
export interface RunHolds {
  /**
   * What a field says, by its name, of a value typed into it that it does not take ("At
   * least 64."): such a value is not in the values, so the call would not be the one shown.
   */
  invalid?: Record<string, string>;
  /** A picture is being uploaded, or a location drawn is being committed: what to say. */
  pending?: string;
  /** The preparation of the call on screen failed, and none is being made. */
  failed?: boolean;
}

/** What Run says while the preparation of the call on screen failed. */
export const NOT_PREPARED = COPY.form.notPrepared;

/**
 * Why Run cannot be pressed now, in words; null when it can. `prepared` is the preparation
 * of exactly the call the values on screen make, or null when there is none yet: one of an
 * earlier call is never passed, and a value a field does not take never runs.
 */
export function whyNotRun(task: Task | undefined, values: Values, prepared: Prepared | null, preparing: boolean, holds: RunHolds = {}): string | null {
  const invalid = holds.invalid ?? {};
  const wrong = fieldsOf(task).find((field) => invalid[field.name]);
  if (wrong) return invalid[wrong.name] ?? null;
  if (holds.pending) return holds.pending;
  const empty = unfilled(task, values);
  if (empty.length > 0) return COPY.form.give(empty.join(", "));
  if (!preparing && !prepared && holds.failed) return NOT_PREPARED;
  if (preparing || !prepared) return COPY.form.checking;
  if (prepared.refused) return prepared.why ?? COPY.form.refused;
  if (!prepared.ready) {
    const missing = Array.isArray(prepared.missing) ? prepared.missing : [];
    if (missing.length === 0) return prepared.why ?? COPY.form.cannot;
    // A key that is not set is said as the host says it, a sentence of its own: "the
    // filler needs FAL_KEY in your env file".
    return missing.map((one) => (one.kind === "no_key" ? `${one.why.charAt(0).toUpperCase()}${one.why.slice(1)}.` : `${one.capability}: ${one.why}`)).join(" ");
  }
  if (!prepared.handle) return COPY.form.checking;
  return null;
}

/**
 * The step a recipe stops after when "Stop before filling" is ticked (O1-63): the one
 * before its fill, when the recipe can hand back that step's outputs (`until_<step>_…`).
 */
export function stopBeforeFill(task: Task | undefined): string | null {
  if (!task || task.kind !== "recipe") return null;
  const tools = Array.isArray(task.tools) ? task.tools : [];
  const at = tools.lastIndexOf("fill");
  const step = at > 0 ? tools[at - 1] : undefined;
  if (!step) return null;
  const outputs = Array.isArray(task.outputs) ? task.outputs : [];
  return outputs.some((output) => output.name.startsWith(`until_${step}_`)) ? step : null;
}

/** The call a form makes: its fields' arguments, and where it stops when it is told to. */
export function callOf(task: Task | undefined, values: Values, stop: boolean): Record<string, unknown> {
  const args = argumentsOf(task, values);
  const step = stop ? stopBeforeFill(task) : null;
  return step ? { ...args, until: step } : args;
}

/** The tag a run ends with: its verdict when it has one, else its outcome. */
export function endTag(outcome: string | undefined, verdict: string | null | undefined): "pass" | "fail" | "unsure" | "done" | "cancelled" | "error" {
  if (verdict === "pass" || verdict === "fail" || verdict === "unsure") return verdict;
  if (outcome === "completed") return "done";
  if (outcome === "cancelled") return "cancelled";
  return "error";
}

/** The task a route names, among those hello lists: of the kit named, or a tool under `tools`. */
export function taskOf(hello: Hello | null, kit: string, name: string): Task | undefined {
  const all = tasksOf(hello);
  return all.find((task) => task.name === name && (task.kit === kit || (kit === "tools" && task.kind === "primitive"))) ?? all.find((task) => task.name === name);
}

/** The kind of task, as its intro says it in the kit's tone: a check, a tool, an edit. */
export function kindWord(task: Task): string {
  if (task.kind === "primitive") return COPY.form.kind.tool;
  const outputs = Array.isArray(task.outputs) ? task.outputs : [];
  return task.kit === "squint" || outputs.length === 0 ? COPY.form.kind.check : COPY.form.kind.edit;
}

export { backendsOf };
