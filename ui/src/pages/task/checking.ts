// Checking's forms (frame D1.9; plan mU, task B2a; O1-26, 27, 28): `check` and `details`
// take a job in the contract job/1, which a person never types. The use case is picked from
// a list at the top of the form, never tabs; the job is built from the pictures given for
// the roles that use case takes and the brief, as the command line's shorthand builds it
// (crates/whizbang-squint/src/job.rs, `Job::shorthand`: the candidate, then the source, then
// each reference as `reference-<n>`); and what is measured first is a checkbox each, offered
// by use case as squint offers it (crates/whizbang-squint/src/details.rs, `takes`).
import type { Task, TaskField } from "../../api/types";
import { COPY } from "../../copy/glossary";
import { argumentsOf, given, idsOf, type Values } from "./form";

/** The actions whose form is built here. */
export const CHECKING = ["check", "details"] as const;

export function isChecking(task: Task | undefined): boolean {
  return !!task && (CHECKING as readonly string[]).includes(task.name);
}

/** The five use cases of squint's table, in its order. */
export const USE_CASES = ["source-fidelity", "reference-consistency", "reality-checks", "brief-compliance", "product-fidelity"] as const;
export type UseCase = (typeof USE_CASES)[number];

/** `check`'s own use case, which takes any pictures and no job. */
export const GENERAL = "general";

/** The roles each use case takes beside its candidate (the rules' `requires_roles`). */
export const ROLES: Record<UseCase, { source: boolean; references: boolean; briefed: boolean }> = {
  "source-fidelity": { source: true, references: false, briefed: false },
  "reference-consistency": { source: false, references: true, briefed: false },
  "reality-checks": { source: false, references: false, briefed: false },
  "brief-compliance": { source: false, references: false, briefed: true },
  "product-fidelity": { source: false, references: true, briefed: false },
};

export function isUseCase(name: string): name is UseCase {
  return (USE_CASES as readonly string[]).includes(name);
}

/** The use cases a form offers: `check` has `general` first; `details` the five alone. */
export function useCasesOf(task: Task): string[] {
  return task.name === "check" ? [GENERAL, ...USE_CASES] : [...USE_CASES];
}

/** The fields the form shows in place of `job`, `images`, `use_case`, `details` and `detail`. */
export interface CheckingFields {
  /** The picture checked, under a use case of the table. */
  candidate?: TaskField;
  source?: TaskField;
  references?: TaskField;
  brief?: TaskField;
  /** Under `general`: the pictures, any of them, as the port takes them. */
  images?: TaskField;
}

/** The pictures, brief and words of one use case's form. */
export function fieldsFor(useCase: string, task: Task): CheckingFields {
  const words = COPY.form.checkingForm;
  const picture = (name: string, label: string, required: boolean): TaskField => ({ name, label, kind: "picture", artifact: "image", required });
  const candidate = picture("candidate", words.candidate, true);
  if (!isUseCase(useCase)) {
    const port = (task.fields ?? []).find((field) => field.name === "images");
    return { images: { name: "images", label: words.pictures, kind: "pictures", artifact: "image", required: true, count: port?.count ?? { min: 1, max: 10 } } };
  }
  const roles = ROLES[useCase];
  return {
    candidate,
    ...(roles.source ? { source: picture("source", words.source, true) } : {}),
    ...(roles.references ? { references: { name: "references", label: words.references, kind: "pictures", artifact: "image", required: true, count: { min: 1, max: 8 } } } : {}),
    brief: { name: "brief", label: words.brief, kind: "text", required: roles.briefed },
  };
}

/** What can be measured first under a use case: the details of a pair, or tiles for one picture. */
export function detailsFor(useCase: string): string[] {
  const paired = useCase === "source-fidelity" || useCase === "reference-consistency" || useCase === "product-fidelity";
  const pair = paired || useCase === "brief-compliance" ? ["align", "change_map", "edge_similarity"] : [];
  const one = useCase === "reality-checks" || useCase === "brief-compliance" ? ["tiles"] : [];
  return [...pair, ...one];
}

/** A job of the contract job/1, as the shorthand builds it, in JSON. */
export function jobOf(useCase: UseCase, source: boolean, references: number, brief: string | null): string {
  const images: Array<{ id: string; role: string; label: string | null }> = [{ id: "candidate", role: "candidate", label: null }];
  if (source) images.push({ id: "source", role: "source", label: null });
  for (let at = 1; at <= references; at += 1) images.push({ id: `reference-${at}`, role: "reference", label: `reference ${at}` });
  return JSON.stringify({ contract: "job/1", use_case: useCase, brief, requirements: [], images });
}

/** What a checking form holds beside its fields' values: the use case and what is measured first. */
export interface CheckingState {
  useCase: string;
  /** The details ticked; none measures nothing. */
  details: string[];
}

/** The names of the descriptor's fields a checking form builds itself, never shown raw. */
export const BUILT = new Set(["job", "images", "use_case", "details", "detail", "tools", "projection", "second_look", "submission", "methods"]);

/** The labels of the use case's required fields that say nothing yet. */
export function unfilledChecking(state: CheckingState, task: Task, values: Values): string[] {
  const fields = fieldsFor(state.useCase, task);
  return [fields.candidate, fields.source, fields.references, fields.brief, fields.images].filter((field): field is TaskField => !!field && !!field.required && !given(values[field.name])).map((field) => field.label ?? field.name);
}

/**
 * The call of a checking form: the job built from the pictures and the use case, the images
 * in its order, the use case and what is measured first; and every other field of the
 * descriptor as the form gives it (the judge).
 */
export function checkingCall(task: Task, state: CheckingState, values: Values): Record<string, unknown> {
  const rest: Values = {};
  for (const [name, value] of Object.entries(values)) if (!BUILT.has(name)) rest[name] = value;
  const args = argumentsOf({ ...task, fields: (task.fields ?? []).filter((field) => !BUILT.has(field.name)) }, rest);
  const ticked = detailsFor(state.useCase).filter((detail) => state.details.includes(detail));
  const measuring = ticked.length > 0 ? { details: "first", detail: ticked.join(",") } : task.name === "details" ? { details: "none" } : {};
  if (!isUseCase(state.useCase)) {
    return { ...args, ...(task.name === "check" ? { use_case: GENERAL } : {}), images: idsOf(values.images) };
  }
  const candidate = idsOf(values.candidate);
  const source = ROLES[state.useCase].source ? idsOf(values.source) : [];
  const references = ROLES[state.useCase].references ? idsOf(values.references) : [];
  const brief = typeof values.brief === "string" && values.brief.trim() !== "" ? values.brief.trim() : null;
  return {
    ...args,
    use_case: state.useCase,
    job: jobOf(state.useCase, source.length > 0, references.length, brief),
    images: [...candidate, ...source, ...references],
    ...measuring,
  };
}
