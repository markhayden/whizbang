// The task form (frames 01, D1.9, D4.05, D4.06; plan mU, task B2a): any action's form, made
// from its descriptor, in the left panel; the picture it works on in the main column. Each
// change is prepared again (a pause for typing, an older answer dropped: api/preparer.ts),
// and Run sends exactly the preparation of the values on screen, never an earlier one, and
// never while a field holds a value it refuses (O1-06, O1-33). Readiness is said per choice
// before Run; a paid run shows its bound against what is left before Run. What a person
// gives is kept as the task's draft, said when the form opens again (O1-40) and listed in
// Home's Continue; a run started forgets it. It runs nothing to its end: the run page is
// task B3's. Task B2b adds every other way an input is given (./inputs/): the library, a
// list in order, an earlier run's output, a mask dropped, a place drawn on the picture, a
// panorama, carry's crop; a draft sent from a run says where it came from, and what its
// recorded call held that no field shows is sent as it was.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { ApiError, artifactPath, IDENTITY, nameOf, overlayPath, type Client } from "../../api/client";
import { dropMask, uploadAs, type Projection } from "../../api/data";
import { afterChange, continuedOf } from "../../api/resume";
import { draftOf, dropDraft, localStore, saveDraft, type Draft } from "../../api/drafts";
import { chainOfDraft, keepStepRun } from "../bundles/bundling";
import { fetchCard } from "../../api/library";
import { callKey, createPreparer, type Preparer } from "../../api/preparer";
import { backendsOf, type Hello, type Picture, type Prepared, type Task, type TaskField } from "../../api/types";
import { Badge } from "../../components/Badge";
import { Clipped } from "../../components/DrawnInputs";
import { EmptyState } from "../../components/EmptyState";
import { kitTone } from "../../components/kitTone";
import { NotReady } from "../../components/NotReady";
import { fits } from "../../components/RunDockCost";
import { SentFrom } from "../../components/SentFrom";
import { FromExample } from "../examples/FromExample";
import { fromExampleOf } from "../examples/examples";
import { COPY } from "../../copy/glossary";
import { ago } from "../../format";
import { actionOf } from "../../shell/keys";
import type { SpendAnswer } from "../../shell/money";
import { hrefOf } from "../../shell/routes";
import { BUILT, checkingCall, detailsFor, fieldsFor, isChecking, isUseCase, useCasesOf, type CheckingState } from "./checking";
import { picturesOf, BackendField, BooleanField, ChoiceField, NumberField, PictureThumb, TextField } from "./fields";
import { callOf, choicesFor, fieldError, fieldsOf, idsOf, kindWord, labelOf, planNeeds, seeded, stopBeforeFill, takesList, taskOf, whyNotRun, type Values } from "./form";
import { BindingPicker } from "./inputs/BindingPicker";
import { cornerOfRun, cropFieldsOf, placedAt } from "./inputs/carry";
import { Library, type LibraryAsk } from "./inputs/Library";
import { useOutputs } from "./inputs/outputs";
import { bindingsOf, moved, offered, overLimit, shortOf, sizeOfFile, toggled, twoToOne, usedIn, withJob, withoutFrom, type Binding } from "./inputs/pick";
import { ListField, PictureField, type Asking } from "./inputs/PictureInputs";
import { Stage, type CropAsk, type Draw } from "./inputs/Stage";
import { markOf } from "./marks";
import { brushWidth, clipped, segmentQuery, shapeOf, toolsOf, type Mark, type PlaceTool } from "./places";
import { RunDock } from "./RunDock";

export interface TaskFormProps {
  hello: Hello | null;
  client: Client;
  kit: string;
  task: string;
  /** Where the page goes: a run started opens its page. */
  go?: (href: string) => void;
  /** The time now, for the draft's line; a test passes its own. */
  now?: () => number;
  /** How long a change waits before it is prepared; a test passes 0. */
  prepareDelay?: number;
}

/** What a draft of this form keeps beside its values. */
interface Kept {
  useCase?: string;
  details?: string[];
  stop?: boolean;
}

/** Where a draft Send to or Run again opened came from (frame D6.2, 6): the run, its task and kit, when, and the fields it filled. */
export interface Sent {
  run: string;
  kit: string;
  title: string;
  at: number;
  fields: string[];
  /** The run whose job a check takes, until its brief is changed. */
  jobOf?: unknown;
}

function sentOf(carried: Record<string, unknown>): Sent | undefined {
  const sent = carried.sent as Partial<Sent> | undefined;
  return sent && typeof sent.run === "string" && typeof sent.title === "string" ? { kit: "", at: 0, fields: [], ...sent } as Sent : undefined;
}

function keptOf(carried: Record<string, unknown>): Record<string, unknown> | undefined {
  const kept = carried.kept;
  return kept && typeof kept === "object" && Object.keys(kept).length > 0 ? (kept as Record<string, unknown>) : undefined;
}

/** What a draft holds that this form sets itself; everything else it carries as it was. */
const OWN = new Set(["kit", "task", "values", "pictures", "at", "useCase", "details", "stop"]);

/**
 * What an opened draft carries that this form does not own (a recipe's kept `set`, `from`
 * and `until`, the result it was sent from, a check's job, the example or the chain's step
 * it came from), so that a save keeps it as it was.
 */
export function carriedOf(draft: Draft | undefined): Record<string, unknown> {
  const carried: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(draft ?? {})) if (!OWN.has(name)) carried[name] = value;
  return carried;
}

/** A field the form lays out: the descriptor's, or a checking form's own; never carry's left and top, which are placed on the picture. */
function shownFields(task: Task, checking: CheckingState | null): TaskField[] {
  const crop = cropFieldsOf(fieldsOf(task));
  if (crop && !checking) return fieldsOf(task).filter((field) => field.name !== crop.left && field.name !== crop.top);
  return checkingFields(task, checking);
}

function checkingFields(task: Task, checking: CheckingState | null): TaskField[] {
  if (!checking) return fieldsOf(task);
  const made = fieldsFor(checking.useCase, task);
  const own = [made.candidate, made.source, made.references, made.images, made.brief].filter((field): field is TaskField => !!field);
  return [...own, ...fieldsOf(task).filter((field) => !BUILT.has(field.name) && !own.some((one) => one.name === field.name))];
}

/** Whether a field is kept out of the way, under its own row (frame 01's Keep out, O1-79). */
function keptOut(field: TaskField): boolean {
  return field.kind === "artifact" && field.artifact === "mask" && !field.required;
}

export function TaskForm(props: TaskFormProps) {
  const task = taskOf(props.hello, props.kit, props.task);
  if (!task) return <EmptyState said={COPY.form.unknownTask(props.task)} action={{ label: COPY.kitMenu.home, href: hrefOf({ name: "home" }) }} />;
  return <Form {...props} task={task} key={`${props.kit}/${task.name}`} />;
}

function Form({ hello, client, kit, task, go = (href) => (window.location.hash = href), now = Date.now, prepareDelay }: Omit<TaskFormProps, "task"> & { task: Task }) {
  const store = localStore();
  const backends = backendsOf(hello);
  const [opened] = useState<Draft | undefined>(() => draftOf(store, task.name));
  const own = (opened ?? {}) as Kept & Partial<Draft>;
  const [values, setValues] = useState<Values>(() => seeded(task, { ...(opened?.values ?? {}) }, backends));
  const [pictures, setPictures] = useState<Record<string, Picture>>(() => ({ ...(opened?.pictures ?? {}) }));
  const [checking, setChecking] = useState<CheckingState | null>(() => {
    if (!isChecking(task)) return null;
    const useCase = typeof own.useCase === "string" ? own.useCase : (useCasesOf(task)[0] ?? "");
    return { useCase, details: Array.isArray(own.details) ? own.details : detailsFor(useCase).filter((one) => one !== "tiles") };
  });
  const [stop, setStop] = useState(own.stop === true);
  const [typed, setTyped] = useState<Record<string, string>>(() => {
    const said: Record<string, string> = {};
    for (const field of fieldsOf(task)) if ((field.kind === "number" || field.kind === "integer") && typeof opened?.values[field.name] === "number") said[field.name] = String(opened.values[field.name]);
    return said;
  });
  const [uploading, setUploading] = useState(0);
  const [refusals, setRefusals] = useState<Record<string, string>>({});
  const [answered, setAnswered] = useState<{ key: string; prepared: Prepared } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [settled, setSettled] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [spend, setSpend] = useState<{ left: number; allowance: number } | null>(null);
  const [draftShown, setDraftShown] = useState(opened !== undefined);
  const [keepOutOpen, setKeepOutOpen] = useState(false);
  const [carried, setCarried] = useState<Record<string, unknown>>(() => carriedOf(opened));
  const touched = useRef(false);
  const [asking, setAsking] = useState<Array<{ field: string; file: File; width: number; height: number }>>([]);
  const [library, setLibrary] = useState<string | null>(null);
  const [drawn, setDrawn] = useState<Record<string, Mark>>({});
  const [clips, setClips] = useState<Record<string, { width: number; height: number }>>({});
  const [placing, setPlacing] = useState(0);
  const [dropping, setDropping] = useState<string | null>(null);
  const [corner, setCorner] = useState<"read" | "dragged" | "ask" | null>(null);
  const latest = useRef<Record<string, number>>({});
  const sent = sentOf(carried);
  const fromExample = fromExampleOf(carried);
  const kept = keptOf(carried);
  const continued = continuedOf(carried);
  const jobOf = carried.jobOf ?? sent?.jobOf;
  // A chain's step (task B9a): run as that step, and kept as the chain's run of it.
  const chained = chainOfDraft(carried);

  const fields = shownFields(task, checking);
  const formTask: Task = { ...task, fields };
  const crop = checking ? null : cropFieldsOf(fieldsOf(task));
  const invalid: Record<string, string> = {};
  for (const field of fields) {
    if (field.kind !== "number" && field.kind !== "integer") continue;
    const said = typed[field.name];
    if (said === undefined) continue;
    const error = fieldError(field, said);
    if (error && said.trim() !== "") invalid[field.name] = error;
  }
  // What a draft's recorded call held that no field shows is sent as it was, and a check's
  // recorded job until its brief changes (plan m7, N1's pass, finding 4).
  const args = { ...kept, ...withJob(checking ? checkingCall(task, checking, values) : callOf(task, values, stop), jobOf) };
  const key = callKey(task.name, args);
  const cropHeld = crop && idsOf(values[crop.crop]).length > 0 && idsOf(values[crop.image]).length > 0 && (typeof values[crop.left] !== "number" || typeof values[crop.top] !== "number") ? COPY.inputs.crop.run : null;
  const pending = uploading > 0 ? COPY.form.uploading : placing > 0 ? COPY.inputs.place.placing : (shortOf(fields, values) ?? cropHeld ?? undefined);
  const missing = whyNotRun(formTask, values, { ready: true, handle: "-" }, false, { invalid, pending });
  const preparable = missing === null;

  const preparer = useRef<Preparer | null>(null);
  useEffect(() => {
    const made = createPreparer({
      prepare: (action, call) => client.prepare(action, call),
      onAnswer: (prepared, call) => {
        setSettled(true);
        setFailedKey(null);
        setAnswered({ key: callKey(call.action, call.args), prepared });
      },
      onError: (error, call) => {
        setSettled(true);
        setFailedKey(callKey(call.action, call.args));
        setProblem(error instanceof ApiError ? error.message : String(error));
      },
      onBusy: setPreparing,
      ...(prepareDelay === undefined ? {} : { delay: prepareDelay }),
    });
    preparer.current = made;
    return () => made.stop();
  }, [client]);
  const shownCall = useRef({ action: task.name, args });
  shownCall.current = { action: task.name, args };
  useEffect(() => {
    if (!preparable) return;
    setProblem(null);
    preparer.current?.change(task.name, shownCall.current.args);
  }, [key, preparable]);

  useEffect(() => {
    client.request<SpendAnswer>("GET", "/api/spend").then(
      (answer) => setSpend(answer && answer.allowance !== null ? { left: answer.left, allowance: answer.allowance } : null),
      () => setSpend(null),
    );
  }, [client]);

  // The draft: kept on every change a person makes, with the pictures it names.
  useEffect(() => {
    if (!touched.current) return;
    const extra: Kept = { ...(checking ? { useCase: checking.useCase, details: checking.details } : {}), ...(stop ? { stop } : {}) };
    saveDraft(store, { ...carried, kit, task: task.name, values, pictures, at: now(), ...extra });
  }, [values, pictures, checking, stop, carried]);

  /**
   * A person changed a field: its "from the run" tag goes; a new brief lets go of a check's
   * recorded job; a new picture or input lets go of a recipe's run from a step, its settings
   * kept; a new crop or picture asks carry's corner again.
   */
  const touch = (name: string) => {
    const field = fieldsOf(task).find((one) => one.name === name);
    const input = field && (field.kind === "picture" || field.kind === "pictures" || field.kind === "artifact");
    setCarried((before) => {
      // A Continue draft (task B3): a change to a field a step before its start takes
      // makes it an ordinary run of the whole recipe; any other change keeps it.
      const continuing = continuedOf(before) !== undefined;
      const now = afterChange(before, name);
      const next = { ...now };
      const was = sentOf(now);
      if (was?.fields.includes(name)) next.sent = { ...was, fields: was.fields.filter((one) => one !== name) };
      if (name === "brief" && (next.jobOf !== undefined || was?.jobOf !== undefined)) {
        delete next.jobOf;
        if (was) next.sent = { ...(next.sent as Sent), jobOf: undefined };
      }
      if (input && !continuing) {
        const left = withoutFrom(keptOf(now));
        if (left) next.kept = left;
        else delete next.kept;
      }
      return next;
    });
    if (crop && (name === crop.crop || name === crop.image)) {
      setCorner(null);
      setValues((current) => {
        const next = { ...current };
        delete next[crop.left];
        delete next[crop.top];
        return next;
      });
    }
  };

  const change = (name: string, value: unknown) => {
    touched.current = true;
    touch(name);
    setValues((current) => {
      const next = { ...current };
      if (value === undefined) delete next[name];
      else next[name] = value;
      return next;
    });
  };

  /** A picture given to a field: one alone, or added at the end of a list. */
  const givePicture = (field: TaskField, picture: Picture) => {
    setPictures((current) => ({ ...current, [picture.id]: picture }));
    touched.current = true;
    touch(field.name);
    setValues((current) => {
      if (field.kind !== "pictures") return { ...current, [field.name]: picture.id };
      // A list is held to its most however many gives are in flight: one past it is dropped.
      const ids = idsOf(current[field.name]);
      const most = field.count?.max ?? null;
      return most !== null && ids.length >= most ? current : { ...current, [field.name]: [...ids, picture.id] };
    });
  };

  /** How many pictures each list has on their way, so a second give does not pass its most. */
  const inFlight = useRef<Record<string, number>>({});

  const refuse = (field: string, said: string | null) =>
    setRefusals((current) => {
      const next = { ...current };
      if (said === null) delete next[field];
      else next[field] = said;
      return next;
    });

  /** A file sent, as the person said it is when asked: the picture as the host kept it, or none, its refusal said. */
  const send = (field: TaskField, file: File, projection?: Projection): Promise<Picture | null> => {
    setUploading((n) => n + 1);
    refuse(field.name, null);
    return uploadAs(client, file, projection).then(
      (picture) => {
        setUploading((n) => n - 1);
        return { id: picture.id, name: picture.name, width: picture.width, height: picture.height, ...(picture.projection ? { projection: picture.projection } : {}) };
      },
      (error: unknown) => {
        setUploading((n) => n - 1);
        refuse(field.name, error instanceof ApiError ? error.message : String(error));
        return null;
      },
    );
  };

  /**
   * Files given to a field: each one's size read from its header first. One over the host's
   * limit is refused before it is sent, naming the limit; one twice as wide as tall is asked
   * about once (a 360° panorama, or flat?) and sent with the answer; any other is sent, and
   * the host decides as the command line does. A list takes them in the order given, however
   * their uploads come back.
   */
  const upload = (field: TaskField, given: File[]) => {
    // One picture alone takes one file; a list, what its most leaves once the pictures it
    // holds and those on their way are counted.
    const most = field.kind === "pictures" ? (field.count?.max ?? null) : null;
    const room = field.kind !== "pictures" ? 1 : most === null ? given.length : Math.max(0, most - idsOf(values[field.name]).length - (inFlight.current[field.name] ?? 0));
    const files = given.slice(0, room);
    if (files.length === 0) return;
    inFlight.current[field.name] = (inFlight.current[field.name] ?? 0) + files.length;
    const landed = (count: number) => (inFlight.current[field.name] = Math.max(0, (inFlight.current[field.name] ?? 0) - count));
    setUploading((n) => n + 1);
    void Promise.all(files.map((file) => sizeOfFile(file).then((size) => ({ file, size })))).then((sized) => {
      setUploading((n) => n - 1);
      const plain = sized.filter(({ file, size }) => {
        if (size && overLimit(size)) refuse(field.name, COPY.inputs.over(nameOf(file), size.width, size.height));
        else if (size && twoToOne(size)) setAsking((now) => [...now, { field: field.name, file, ...size }]);
        else return true;
        return false;
      });
      landed(files.length - plain.length);
      void Promise.all(plain.map(({ file }) => send(field, file))).then((pictures) => {
        landed(plain.length);
        for (const picture of pictures) if (picture) givePicture(field, picture);
      });
    });
  };
  const answer = (panorama: boolean) => {
    const [first] = asking;
    if (!first) return;
    setAsking((now) => now.slice(1));
    const field = fields.find((one) => one.name === first.field);
    if (field) void send(field, first.file, panorama ? "equirectangular" : "flat").then((picture) => picture && givePicture(field, picture));
  };

  const forScreen = answered !== null && answered.key === key ? answered.prepared : null;
  const shown = answered?.prepared ?? null;
  const why = whyNotRun(formTask, values, forScreen, preparing || (preparable && !forScreen && failedKey !== key), { invalid, pending, failed: failedKey === key });

  // A paid run whose worst case is over what is left is never started (D4.05), by any key.
  const over = !!forScreen && (forScreen.bound ?? 0) > 0 && spend !== null && !fits(forScreen.bound ?? 0, spend.left);
  const run = () => {
    if (why !== null || over || starting || !forScreen?.handle) return;
    setStarting(true);
    setProblem(null);
    client.start({ action: task.name, arguments: args, handle: forScreen.handle, ...(continued ? { continues: continued.continues } : {}), ...(chained ? { replay: { bundle: chained.digest, step: chained.step } } : {}) }).then(
      (started) => {
        dropDraft(store, task.name);
        if (chained) keepStepRun(store, chained, started.run, now());
        go(hrefOf({ name: "run", id: started.run }));
      },
      (error: unknown) => {
        setStarting(false);
        if (error instanceof ApiError && error.status === 409 && error.kind === "stale") {
          setAnswered(null);
          setProblem(COPY.form.stale(error.message));
          preparer.current?.now(shownCall.current.action, shownCall.current.args);
          return;
        }
        setProblem(error instanceof ApiError ? error.message : String(error));
      },
    );
  };
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (actionOf(event)?.kind !== "run") return;
      event.preventDefault();
      runRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const startOver = () => {
    dropDraft(store, task.name);
    touched.current = false;
    setValues(seeded(task, {}, backends));
    setPictures({});
    setTyped({});
    setStop(false);
    setDraftShown(false);
    setCarried({});
    setAsking([]);
    setDrawn({});
    setClips({});
    setCorner(null);
  };

  // The picture the main column shows and a place is drawn on: carry's whole picture, the
  // one a drawn field is on, else the first picture field's.
  const drawnOn = fields.find((field) => field.on && fields.some((one) => one.name === field.on))?.on;
  const first = fields.find((field) => field.name === (crop?.image ?? drawnOn)) ?? fields.find((field) => field.kind === "picture" || field.kind === "pictures");
  const shownPicture = first ? idsOf(values[first.name])[0] : undefined;

  // A picture given by identity alone (sent from a run, picked in search) is named from the
  // library's card, so a field never names it by its identity.
  const asked = useRef(new Set<string>());
  const givenIds = fields.filter((field) => field.kind === "picture" || field.kind === "pictures").flatMap((field) => idsOf(values[field.name]));
  useEffect(() => {
    for (const id of givenIds) {
      if ((pictures[id]?.name && pictures[id]?.width) || asked.current.has(id) || !IDENTITY.test(id)) continue;
      asked.current.add(id);
      fetchCard(client, id).then(
        (card) => setPictures((current) => ({ ...current, [id]: { ...current[id], id, name: current[id]?.name || card.name || "", ...(card.width && card.height ? { width: card.width, height: card.height } : {}) } })),
        () => undefined,
      );
    }
  }, [givenIds.join(",")]);

  // carry's corner: read from the run of view that cut the crop from the picture, else asked
  // of the person, who drags the crop's outline into place; asked again when either changes.
  const dragged = useRef(false);
  const cropId = crop ? idsOf(values[crop.crop])[0] : undefined;
  const imageId = crop ? idsOf(values[crop.image])[0] : undefined;
  const imageSize = imageId ? pictures[imageId] : undefined;
  useEffect(() => {
    if (!crop || !cropId || !imageId || !imageSize?.width || !imageSize.height) return;
    if (typeof values[crop.left] === "number" && typeof values[crop.top] === "number") {
      setCorner((now) => now ?? "dragged");
      return;
    }
    let gone = false;
    dragged.current = false;
    setCorner("ask");
    cornerOfRun(client, cropId, imageId, { width: imageSize.width, height: imageSize.height }).then(
      (found) => {
        // A corner dragged while the read was out wins: the read is dropped.
        if (gone || !found || dragged.current) return;
        setCorner("read");
        setValues((current) => ({ ...current, [crop.left]: found.left, [crop.top]: found.top }));
      },
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [cropId, imageId, imageSize?.width, imageSize?.height]);

  // The earlier runs' outputs each binding field offers, read fresh.
  const bindingTypes = [...new Set(fields.filter((field) => field.kind === "artifact" && field.artifact).map((field) => field.artifact!))];
  const { outputs, more } = useOutputs(client, bindingTypes);
  const [clock] = useState(now);

  /** A place drawn on the picture: segment's query, or a location committed on the picture. */
  const onMark = (tool: PlaceTool, mark: Mark) => {
    const target = toolsOf(fields).find((one) => one.tool === tool)?.field;
    const picture = shownPicture ? pictures[shownPicture] : undefined;
    if (!target || !shownPicture) return;
    if (target.canvas === "point_or_box") {
      const query = segmentQuery(mark);
      if (!query) return;
      setDrawn((current) => ({ ...current, [target.name]: mark }));
      change(target.name, query.query);
      const kind = fields.find((one) => one.name === "kind" && one.kind === "choice" && (one.choices ?? []).includes(query.kind));
      if (kind) change(kind.name, query.kind);
      return;
    }
    let placed = mark;
    if (mark.kind === "box" && picture?.width && picture.height) {
      const cut = clipped(mark, picture.width, picture.height);
      placed = cut.mark;
      setClips((current) => {
        const next = { ...current };
        if (cut.cut) next[target.name] = { width: cut.mark.w, height: cut.mark.h };
        else delete next[target.name];
        return next;
      });
      if (cut.mark.w === 0 || cut.mark.h === 0) return;
    }
    const shape = shapeOf(placed, target.draw);
    if (!shape) return;
    setDrawn((current) => ({ ...current, [target.name]: placed }));
    const mine = (latest.current[target.name] = (latest.current[target.name] ?? 0) + 1);
    setPlacing((n) => n + 1);
    refuse(target.name, null);
    client.commitLocation(shownPicture, shape).then(
      (made) => {
        setPlacing((n) => n - 1);
        if (latest.current[target.name] === mine) change(target.name, made.id);
      },
      (error: unknown) => {
        setPlacing((n) => n - 1);
        if (latest.current[target.name] === mine) refuse(target.name, error instanceof ApiError ? error.message : String(error));
      },
    );
  };

  /** A grey mask file dropped on a mask field, kept on the picture the form shows. */
  const onMaskDrop = (field: TaskField, files: File[]) => {
    const [file] = files;
    if (!file) return;
    if (!shownPicture) return refuse(field.name, COPY.inputs.binding.noPicture);
    refuse(field.name, null);
    setDropping(field.name);
    dropMask(client, file, shownPicture).then(
      (mask) => {
        setDropping(null);
        setPictures((current) => ({ ...current, [mask.id]: { id: mask.id, name: mask.name, width: mask.width, height: mask.height } }));
        change(field.name, takesList(field) ? [...idsOf(values[field.name]), mask.id] : mask.id);
      },
      (error: unknown) => {
        setDropping(null);
        refuse(field.name, error instanceof ApiError ? error.message : String(error));
      },
    );
  };

  const names: Record<string, string> = Object.fromEntries(Object.entries(pictures).map(([id, one]) => [id, one.name]));
  const from = (name: string) => sent?.fields.includes(name) ?? false;

  /** An artifact field: the earlier runs' outputs of its type, a mask dropped, or a place drawn. */
  const bindingField = (field: TaskField, value: unknown) => {
    const type = field.artifact ?? "";
    const read = outputs[type];
    const mark = drawn[field.name];
    const drawable = type === "location" && (field.draw ?? []).length > 0;
    const bindings: Binding[] = offered(bindingsOf(read?.runs ?? [], type, clock), type, value, !!mark, names);
    const clip = clips[field.name];
    const lead = drawable ? (
      <div class="pick-place">
        <span class="pick-place__said">{mark ? placeWords(mark) : COPY.inputs.place.empty((field.draw ?? []).join(" or "))}</span>
        {clip ? <Clipped width={clip.width} height={clip.height} /> : null}
      </div>
    ) : null;
    return (
      <BindingPicker
        key={field.name}
        field={field}
        bindings={bindings}
        value={value}
        failed={read?.failed}
        more={read?.more}
        from={from(field.name)}
        error={refusals[field.name]}
        lead={lead}
        dropping={dropping === field.name}
        foot={drawable ? COPY.inputs.binding.drawNew : type === "mask" ? COPY.inputs.binding.dropMask : undefined}
        thumb={(binding) => {
          const shown = type === "mask" || type === "location" ? binding.id : binding.picture;
          return shown && IDENTITY.test(shown) ? <PictureThumb client={client} id={shown} /> : null;
        }}
        onPick={(id) => {
          setDrawn((current) => {
            const next = { ...current };
            delete next[field.name];
            return next;
          });
          if (takesList(field)) change(field.name, toggled(idsOf(value), id));
          else change(field.name, idsOf(value)[0] === id ? undefined : id);
        }}
        onMore={() => more(type)}
        onDrop={type === "mask" ? (files) => onMaskDrop(field, files) : undefined}
      />
    );
  };

  const fieldOf = (field: TaskField) => {
    const value = values[field.name];
    switch (field.kind) {
      case "picture":
      case "pictures": {
        const common = {
          field,
          client,
          pictures,
          error: refusals[field.name],
          from: from(field.name),
          asking: asking[0]?.field === field.name ? ({ name: nameOf(asking[0].file), width: asking[0].width, height: asking[0].height, answer } satisfies Asking) : null,
          onFiles: (files: File[]) => upload(field, files),
          onRefused: (said: string) => refuse(field.name, said),
          onLibrary: () => setLibrary(field.name),
        };
        if (field.kind === "picture") return <PictureField key={field.name} {...common} value={value} onClear={() => change(field.name, undefined)} />;
        const ids = idsOf(value);
        return <ListField key={field.name} {...common} value={ids} onMove={(at, to) => change(field.name, moved(ids, at, to))} onRemove={(at) => change(field.name, ids.filter((_, index) => index !== at))} />;
      }
      case "artifact":
        return bindingField(field, value);
      case "number":
      case "integer": {
        const said = typed[field.name] ?? (typeof value === "number" ? String(value) : "");
        return (
          <NumberField
            key={field.name}
            field={field}
            typed={said}
            error={invalid[field.name] ?? null}
            onChange={(text) => {
              setTyped((current) => ({ ...current, [field.name]: text }));
              const error = fieldError(field, text);
              change(field.name, text.trim() === "" || error ? undefined : Number(text));
            }}
          />
        );
      }
      case "boolean":
        return <BooleanField key={field.name} field={field} value={value} onChange={(on) => change(field.name, on)} />;
      case "choice":
        return <ChoiceField key={field.name} field={field} value={value} onChange={(picked) => change(field.name, picked)} />;
      case "backend":
        return <BackendField key={field.name} field={field} choices={choicesFor(field, shown, backends, settled)} value={value} onChange={(picked) => change(field.name, picked)} />;
      default:
        return <TextField key={field.name} field={field} value={value} from={from(field.name)} onChange={(text) => change(field.name, text)} />;
    }
  };

  // A backend picked that is not ready: said on the form, before Run, with its way out (D4.06).
  const unready = fields
    .filter((field) => field.kind === "backend")
    .map((field) => ({ field, choice: choicesFor(field, shown, backends, settled).find((one) => one.value === values[field.name]) }))
    .filter(({ choice }) => choice && choice.readiness !== "ready" && choice.readiness !== "checking");
  const outs = fields.filter(keptOut);
  const plain = fields.filter((field) => !keptOut(field));
  const stopStep = checking ? null : stopBeforeFill(task);
  const mark = markOf(task.name);
  const tone = kitTone(Math.max(0, (hello?.kits ?? []).findIndex((one) => one.id === task.kit)));
  const plan = forScreen ?? shown;
  const attempts = plan?.attempts ?? null;

  const form = (
    <div class="task-form">
      <div class="task-form__scroll">
        {sent ? (
          <SentFrom
            task={sent.title}
            when={ago(sent.at, now())}
            tone={kitTone(Math.max(0, (hello?.kits ?? []).findIndex((one) => one.id === sent.kit)))}
            onBack={() => go(hrefOf({ name: "run", id: sent.run }))}
          />
        ) : null}
        {fromExample ? <FromExample example={fromExample} /> : null}
        <header class="task-form__intro">
          <div class={`task-form__kit tone-text--${tone}`}>
            {`${task.kit ?? COPY.form.kind.tool} · ${kindWord(task)}`.toUpperCase()}
            {mark ? <Badge kind={mark} /> : null}
          </div>
          <h1 class="task-form__title">{task.title ?? task.name}</h1>
          {task.purpose ? <p class="task-form__said">{task.purpose}</p> : null}
          {task.use ? <p class="task-form__use">{task.use}</p> : null}
          <a class="task-form__record" href={hrefOf({ name: "record", record: task.name })}>
            {COPY.form.record(task.kind === "primitive")}
          </a>
        </header>
        {draftShown && opened ? (
          <div class="task-form__draft">
            <Badge kind="draft" />
            <span>{COPY.form.draft.kept(ago(opened.at, now()))}</span>
            <button type="button" class="task-form__link" onClick={startOver}>
              {COPY.form.draft.startOver}
            </button>
          </div>
        ) : null}
        {checking ? (
          <div class="task-field">
            <label class="task-field__label" for="field-use-case">
              {COPY.form.checkingForm.useCase}
            </label>
            <select
              id="field-use-case"
              class="task-field__select"
              value={checking.useCase}
              onChange={(event) => {
                const useCase = (event.currentTarget as HTMLSelectElement).value;
                touched.current = true;
                setChecking({ useCase, details: detailsFor(useCase).filter((one) => one !== "tiles") });
              }}
            >
              {useCasesOf(task).map((one) => (
                <option key={one} value={one}>
                  {isUseCase(one) ? one : COPY.form.checkingForm.general}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {continued ? (
          <p class="task-form__kept" role="note">
            {COPY.run.continues(continued.continues.run, continued.kept_steps.join(", "), continued.runs.join(", "))}
            {continued.again.map((one) => ` ${COPY.run.runsAgain(one.step, one.why)}`).join("")}
          </p>
        ) : kept ? (
          <p class="task-form__kept" role="note">
            {COPY.inputs.kept(Object.keys(kept).join(", "))}
          </p>
        ) : null}
        {chained ? (
          <p class="task-form__kept task-form__chain" role="note">
            {COPY.chainReplay.draft(chained.step + 1, chained.titles?.[0] ?? chained.digest.slice(7, 19))}
          </p>
        ) : null}
        {jobOf !== undefined && jobOf !== null ? (
          <p class="task-form__kept" role="note">
            {COPY.inputs.job}
          </p>
        ) : null}
        {plain.map(fieldOf)}
        {crop ? (
          <div class="task-field" data-field="crop-place">
            <span class="task-field__label">{COPY.inputs.crop.label}</span>
            <p class="task-field__purpose pick-crop">
              {!cropId || !imageId
                ? COPY.inputs.crop.needs
                : typeof values[crop.left] === "number" && typeof values[crop.top] === "number"
                  ? corner === "read"
                    ? COPY.inputs.crop.read(values[crop.left] as number, values[crop.top] as number)
                    : COPY.inputs.crop.dragged(values[crop.left] as number, values[crop.top] as number)
                  : COPY.inputs.crop.ask}
            </p>
          </div>
        ) : null}
        {outs.length > 0 ? (
          <div class="task-keep">
            <button type="button" class="task-keep__row" aria-expanded={keepOutOpen} onClick={() => setKeepOutOpen(!keepOutOpen)}>
              <span class="task-keep__label">
                {outs.map((field) => field.label ?? field.name).join(", ")} <span class="task-keep__optional">{`· ${COPY.form.optional}`}</span>
              </span>
              <span class="task-keep__count">{COPY.form.keepOutHere(outs.filter((field) => idsOf(values[field.name]).length > 0).length)}</span>
            </button>
            {keepOutOpen ? outs.map(fieldOf) : null}
          </div>
        ) : null}
        {checking && detailsFor(checking.useCase).length > 0 ? (
          <fieldset class="task-first">
            <legend class="task-field__label">{COPY.form.checkingForm.first}</legend>
            {detailsFor(checking.useCase).map((detail) => (
              <label class="task-check" key={detail}>
                <input
                  type="checkbox"
                  class="control__box"
                  name="detail"
                  value={detail}
                  checked={checking.details.includes(detail)}
                  onChange={(event) => {
                    const on = (event.currentTarget as HTMLInputElement).checked;
                    touched.current = true;
                    setChecking({ ...checking, details: on ? [...checking.details, detail] : checking.details.filter((one) => one !== detail) });
                  }}
                />
                <span class="task-check__label">{COPY.form.checkingForm.details[detail] ?? detail}</span>
              </label>
            ))}
          </fieldset>
        ) : null}
        {stopStep ? (
          <label class="task-check">
            <input
              type="checkbox"
              class="control__box"
              id="field-stop"
              checked={stop}
              onChange={(event) => {
                touched.current = true;
                setStop((event.currentTarget as HTMLInputElement).checked);
              }}
            />
            <span class="task-check__words">
              <span class="task-check__label">{COPY.form.stop.label}</span>
              <span class="task-check__said">{COPY.form.stop.said}</span>
            </span>
          </label>
        ) : null}
        {unready.map(({ field, choice }) => (
          <NotReady
            key={field.name}
            place={COPY.form.notReady.place(task.name)}
            title={COPY.form.notReady.title(choice!.label)}
            said={choice!.why ?? ""}
            actions={
              <a class={`button ${choice!.readiness === "not_approved" ? "button--main" : "button--second"}`} href={hrefOf({ name: "models", focus: field.capability ? { kind: choice!.readiness === "not_approved" ? "approve" : "backend", capability: field.capability, backend: choice!.value } : undefined })}>
                {choice!.readiness === "not_approved" ? COPY.form.notReady.approve : COPY.form.notReady.models}
              </a>
            }
          />
        ))}
        {problem ? (
          <p class="task-form__problem" role="alert">
            {problem}
          </p>
        ) : null}
      </div>
      <RunDock
        needs={planNeeds(plan, backends)}
        bound={plan ? (plan.bound ?? 0) : null}
        attempts={attempts}
        stale={preparing}
        unmatched={!preparing && plan !== null && forScreen === null}
        ready={plan ? plan.ready !== false : true}
        why={starting ? COPY.form.checking : why !== null && unready.length > 0 && forScreen !== null && forScreen.ready === false ? COPY.form.notReadyRun(unready.map(({ field }) => field.capability ?? field.name).join(", ")) : why}
        whySaidAbove={unready.length > 0}
        spend={spend}
        onRun={run}
        onFewer={() => {
          const field = fields.find((one) => one.name === "attempts" || one.name === "most_attempts");
          if (field && attempts) {
            setTyped((current) => ({ ...current, [field.name]: String(attempts.allowed) }));
            change(field.name, attempts.allowed);
          }
        }}
        onAllowance={() => go(hrefOf({ name: "models", focus: { kind: "allowance" } }))}
      />
    </div>
  );
  const uploadFirst = useRef<((files: File[]) => void) | undefined>(undefined);
  uploadFirst.current = first ? (files) => upload(first, files.slice(0, 1)) : undefined;
  // What the main column shows, said again on every render: the picture, the tools a place is
  // drawn with and what is drawn, carry's crop to drag, the library while it is open, and,
  // for a task that takes a mask and no picture, the mask over its picture.
  const picture = shownPicture ? pictures[shownPicture] : undefined;
  const tools = toolsOf(fields);
  const libraryField = library ? fields.find((field) => field.name === library) : undefined;
  const maskOnly = !first ? fields.find((field) => field.kind === "artifact" && field.artifact === "mask" && idsOf(values[field.name]).length > 0) : undefined;
  const cropPicture = cropId ? pictures[cropId] : undefined;
  useEffect(() => {
    const draw: Draw | undefined = tools.length > 0 ? { tools: tools.map((one) => one.tool), marks: Object.values(drawn), width: brushWidth(picture?.width ?? 0, picture?.height ?? 0), onMark } : undefined;
    const cropAsk: CropAsk | undefined =
      crop && cropId && imageId && corner !== null && cropPicture?.width && cropPicture.height && picture?.width && picture.height
        ? {
            width: cropPicture.width,
            height: cropPicture.height,
            at: typeof values[crop.left] === "number" && typeof values[crop.top] === "number" ? { left: values[crop.left] as number, top: values[crop.top] as number } : null,
            onPlace: (left, top) => {
              const at = placedAt(left, top, { width: cropPicture.width!, height: cropPicture.height! }, { width: picture.width!, height: picture.height! });
              touched.current = true;
              dragged.current = true;
              setCorner("dragged");
              setValues((current) => ({ ...current, [crop.left]: at.left, [crop.top]: at.top }));
            },
          }
        : undefined;
    const libraryAsk: LibraryAsk | undefined = libraryField
      ? {
          label: labelOf(libraryField),
          current: idsOf(values[libraryField.name])[0],
          usedIn: (id) => usedIn(id, fields, values, libraryField.name),
          onPick: (picked) => {
            setLibrary(null);
            givePicture(libraryField, { ...pictures[picked.id], ...picked });
          },
          onClose: () => setLibrary(null),
        }
      : undefined;
    canvas.set({ id: shownPicture, picture, onFiles: (files) => uploadFirst.current?.(files), draw, crop: cropAsk, library: libraryAsk, mask: maskOnly ? idsOf(values[maskOnly.name])[0] : undefined });
  });
  useEffect(() => () => canvas.set({}), []);
  return form;
}

/** What a place drawn on the picture is, in words. */
function placeWords(mark: Mark): string {
  if (mark.kind === "box") return COPY.inputs.place.box(Math.abs(mark.w), Math.abs(mark.h), Math.min(mark.x, mark.x + mark.w), Math.min(mark.y, mark.y + mark.h));
  if (mark.kind === "point") return `${mark.x} ${mark.y}`;
  return COPY.inputs.place.stroke(mark.points.length);
}

/** What the main column shows: the picture the form in the left panel works on. */
interface Shown {
  id?: string;
  picture?: Picture;
  onFiles?: (files: File[]) => void;
  draw?: Draw;
  crop?: CropAsk;
  library?: LibraryAsk;
  /** A mask given to a task that takes no picture, shown over the picture it lies on. */
  mask?: string;
}

/** The form and the main column are two places of one page: the form says what is shown. */
export const canvas = (() => {
  let shown: Shown = {};
  const listeners = new Set<(next: Shown) => void>();
  return {
    get: () => shown,
    set: (next: Shown) => {
      shown = next;
      for (const listener of listeners) listener(next);
    },
    listen: (listener: (next: Shown) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
})();

/** The main column of the task's page, following what the form shows. */
export function TaskMain({ client }: { client: Client }) {
  const [shown, setShown] = useState<Shown>(canvas.get());
  useEffect(() => {
    const stop = canvas.listen(setShown);
    // The form may have said what is shown before this listened.
    setShown(canvas.get());
    return stop;
  }, []);
  return <TaskCanvas client={client} {...shown} />;
}

/**
 * The main column: the picture the form works on, drawn on with the task's tools; or where
 * one is dropped to start; or the library, over it while a field picks from it; or the mask
 * a task that takes no picture is given, over its picture as the host draws it.
 */
export function TaskCanvas({ client, id, picture, onFiles, draw, crop, library, mask }: { client: Client } & Shown) {
  const [src, setSrc] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const path = id && IDENTITY.test(id) ? artifactPath(id) : !id && mask && IDENTITY.test(mask) ? overlayPath(mask) : null;
  useEffect(() => {
    setSrc(null);
    setNatural(null);
    if (!path) return;
    const controller = new AbortController();
    client.blobUrl(path, controller.signal).then(setSrc, () => setSrc(null));
    return () => controller.abort();
  }, [client, path]);
  useEffect(() => {
    if (!src || (picture?.width && picture.height)) return;
    const image = new Image();
    image.onload = () => setNatural({ width: image.naturalWidth, height: image.naturalHeight });
    image.src = src;
  }, [src, picture?.width, picture?.height]);
  const size = useMemo(() => (picture?.width && picture.height ? COPY.form.picture.size(picture.width, picture.height) : null), [picture]);
  if (library) {
    return (
      <div class="task-canvas task-canvas--library">
        <Library client={client} ask={library} />
      </div>
    );
  }
  if (!id && mask) {
    return (
      <div class="task-canvas">
        <span class="task-canvas__size">{COPY.inputs.canvas.mask}</span>
        {src ? <img class="task-canvas__picture" src={src} alt={COPY.inputs.canvas.mask} /> : null}
      </div>
    );
  }
  if (!id) {
    return (
      <div
        class="task-canvas task-canvas--empty"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const files = picturesOf(Array.from(event.dataTransfer?.files ?? []));
          if (files.length > 0) onFiles?.(files);
        }}
      >
        <EmptyState title={COPY.form.canvas.title} said={COPY.form.canvas.said} />
      </div>
    );
  }
  const width = picture?.width || natural?.width || 0;
  const height = picture?.height || natural?.height || 0;
  return (
    <div class="task-canvas">
      {size ? <span class="task-canvas__size">{size}</span> : null}
      {src ? <Stage src={src} name={picture?.name ?? ""} width={width} height={height} draw={draw} crop={crop} /> : null}
    </div>
  );
}
