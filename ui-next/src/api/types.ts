// What the playground API answers and takes, as the page reads it (ADR 0041). Carried from
// ui/src/api.ts, its types and the two readers of hello (plan mU, task B1b, item 5; spec
// decision 6).

/** What `GET /api/hello` answers (plan m5, task W1, item 2). */
export interface Hello {
  version: string;
  store?: string;
  kits?: HelloKit[];
  /** The tools (primitives), each with the kit its tasks use it in, or none. */
  tools?: Task[];
  /** Always an array from the host; read through `backendsOf`, which holds to that. */
  backends?: HelloBackend[];
  /** Why the backends' readiness could not be read, when it could not. */
  backends_error?: string;
  /**
   * The allowance of the newest reset; what was spent since it, and what runs still going
   * hold beyond that; whether that count is exact (else it is at least that); what is left.
   */
  allowance?: { allowance: number; left: number; spent?: number; held?: number; exactly?: boolean; since?: string };
}

export interface HelloKit {
  id: string;
  name?: string;
  line?: string;
  /** How many tools the kit's tasks use. */
  tools?: number;
  tasks?: Task[];
}

/** A task (a recipe or a loop) or a tool (a primitive), with the form that runs it. */
export interface Task {
  name: string;
  kit?: string | null;
  title?: string;
  kind?: "recipe" | "loop" | "primitive";
  purpose?: string;
  use?: string | null;
  /** The other kit a loop uses, by its id. */
  uses?: string | null;
  shape?: string;
  /** The actions its steps call, in order. */
  tools?: string[];
  fields?: TaskField[];
  outputs?: Array<{ name: string; type: string }>;
  plans?: boolean;
}

export type FieldKind = "text" | "number" | "integer" | "boolean" | "choice" | "backend" | "picture" | "pictures" | "artifact";

/** One input of a task's form, from its descriptor (or, for squint's use cases, the host's form). */
export interface TaskField {
  name: string;
  label?: string;
  purpose?: string;
  kind: FieldKind;
  required?: boolean;
  default?: unknown;
  min?: number | null;
  max?: number | null;
  choices?: string[] | null;
  /** For a backend field: the capability it chooses for. */
  capability?: string | null;
  /** For a picture, pictures or artifact field: the artifact type it takes. */
  artifact?: string | null;
  count?: { min: number; max: number | null } | null;
  /** For a location: what may be drawn on the canvas. */
  draw?: Array<"box" | "polygon" | "stroke" | "line"> | null;
  /** The picture field it is drawn on. */
  on?: string | null;
  /** `point_or_box`: segment's query, filled from a click or a drag on the canvas. */
  canvas?: "point_or_box" | null;
}

export interface HelloBackend {
  name: string;
  ready: boolean;
  capability?: string;
  kind?: string;
  model?: string | null;
  default?: boolean;
  missing?: string | null;
  why?: string;
  size?: number | null;
}

/** The backends hello lists: an empty list for anything that is not an array. */
export function backendsOf(hello: Hello | null | undefined): HelloBackend[] {
  return Array.isArray(hello?.backends) ? hello.backends : [];
}

/** Every task and tool hello lists, with the kit each is under (a tool's may be none). */
export function tasksOf(hello: Hello | null | undefined): Task[] {
  const kits = Array.isArray(hello?.kits) ? hello.kits : [];
  const tasks = kits.flatMap((kit) => (Array.isArray(kit.tasks) ? kit.tasks.map((task) => ({ ...task, kit: task.kit ?? kit.id })) : []));
  const tools = Array.isArray(hello?.tools) ? hello.tools : [];
  return [...tasks, ...tools];
}

/** One need of a preparation, as the plan block shows it. */
export interface PreparedNeed {
  capability: string;
  backend: string;
  model?: string | null;
  requests: number;
  each: number;
  bound: number;
  local?: boolean;
  /** Whether its backend is ready; a need that is not is neither local nor free. */
  ready?: boolean;
  /** Why its backend is not ready, in words: "the filler needs FAL_KEY in your env file". */
  why?: string | null;
}

/** One choice of a backend field, prepared alone. */
export interface PreparedChoice {
  value: string;
  ready: boolean;
  kind: string;
  why?: string | null;
  size?: number | null;
}

/** What `POST /api/prepare` answers. */
export interface Prepared {
  ready: boolean;
  handle?: string | null;
  refused?: boolean;
  kind?: string | null;
  why?: string | null;
  missing?: Array<{ capability: string; kind: string; why: string }>;
  needs?: PreparedNeed[];
  bound?: number;
  attempts?: { asked: number; allowed: number } | null;
  choices?: Record<string, PreparedChoice[]>;
}

/** One output a completed step's run committed, as its `step_ended` says it: absent from a line kept before outputs were said, or one they would take past its bound. */
export interface StepOutput {
  port: string;
  type: string;
  id: string;
}

/** A typed event beside a journal line's message (K1). */
export type RunEvent =
  | { kind: "step_started"; step: string; action: string; attempt?: number }
  | { kind: "step_ended"; step: string; outcome: string; run: string; attempt?: number; outputs?: StepOutput[] }
  | { kind: "attempt_started"; number: number; changed?: string }
  | { kind: "answered"; capability: string; backend: string; model: string; ms: number; ended: string };

export interface JournalLine {
  seq: number;
  at_ms: number;
  message: string;
  event?: RunEvent | null;
}

export interface RunOutput {
  port: string;
  type: string;
  id: string;
}

/** What `GET /api/runs/{id}?after=` answers. */
export interface Polled {
  run: string;
  state: "running" | "stopping" | "ended" | "not_here" | "abandoned" | "removed";
  outcome?: string;
  events: JournalLine[];
  next: number;
  skipped: number;
  action?: string | null;
  arguments?: Record<string, unknown> | null;
  spent?: number;
  reserved?: number;
  outputs?: RunOutput[];
  verdict?: "pass" | "fail" | "unsure" | null;
}

/** One run still going, as `GET /api/runs?open=1` lists it. */
export interface OpenRun {
  run: string;
  action: string;
  started_ms: number;
  state: string;
}

/** A picture the store holds, as the playground imported it. */
export interface Picture {
  id: string;
  name: string;
  width?: number;
  height?: number;
  at_ms?: number;
  /** How the host stored it: flat, or a 360° panorama (task H2's `projection`). */
  projection?: "flat" | "equirectangular";
}

/** A shape drawn on the canvas, in the picture's pixels, as `POST /api/locations` takes it. */
export type DrawnShape =
  | { kind: "box"; left: number; top: number; right: number; bottom: number }
  | { kind: "polygon"; points: Array<[number, number]> }
  | { kind: "stroke"; points: Array<[number, number]>; radius: number }
  | { kind: "line"; points: Array<[number, number]>; width: number };
