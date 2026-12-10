// The task form (frames 01, D1.9, D4.05, D4.06; plan mU, task B2a): any action's form, made
// from its descriptor, in the left panel; the picture it works on in the main column. Each
// change is prepared again (a pause for typing, an older answer dropped: api/preparer.ts),
// and Run sends exactly the preparation of the values on screen, never an earlier one, and
// never while a field holds a value it refuses (O1-06, O1-33). Readiness is said per choice
// before Run; a paid run shows its bound against what is left before Run. What a person
// gives is kept as the task's draft, said when the form opens again (O1-40) and listed in
// Home's Continue; a run started forgets it. It runs nothing to its end: the run page is
// task B3's.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { ApiError, artifactPath, IDENTITY, type Client } from "../../api/client";
import { draftOf, dropDraft, localStore, saveDraft, type Draft } from "../../api/drafts";
import { callKey, createPreparer, type Preparer } from "../../api/preparer";
import { backendsOf, type Hello, type Picture, type Prepared, type Task, type TaskField } from "../../api/types";
import { Badge } from "../../components/Badge";
import { EmptyState } from "../../components/EmptyState";
import { kitTone } from "../../components/kitTone";
import { NotReady } from "../../components/NotReady";
import { fits } from "../../components/RunDockCost";
import { COPY } from "../../copy/glossary";
import { ago } from "../../format";
import { actionOf } from "../../shell/keys";
import type { SpendAnswer } from "../../shell/money";
import { hrefOf } from "../../shell/routes";
import { BUILT, checkingCall, detailsFor, fieldsFor, isChecking, isUseCase, useCasesOf, type CheckingState } from "./checking";
import { picturesOf, ArtifactField, BackendField, BooleanField, ChoiceField, NumberField, PictureField, PicturesField, TextField } from "./fields";
import { callOf, choicesFor, fieldError, fieldsOf, idsOf, kindWord, planNeeds, seeded, stopBeforeFill, taskOf, whyNotRun, type Values } from "./form";
import { markOf } from "./marks";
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

/** A field the form lays out: the descriptor's, or a checking form's own. */
function shownFields(task: Task, checking: CheckingState | null): TaskField[] {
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
  const kept = (opened ?? {}) as Kept & Partial<Draft>;
  const [values, setValues] = useState<Values>(() => seeded(task, { ...(opened?.values ?? {}) }, backends));
  const [pictures, setPictures] = useState<Record<string, Picture>>(() => ({ ...(opened?.pictures ?? {}) }));
  const [checking, setChecking] = useState<CheckingState | null>(() => {
    if (!isChecking(task)) return null;
    const useCase = typeof kept.useCase === "string" ? kept.useCase : (useCasesOf(task)[0] ?? "");
    return { useCase, details: Array.isArray(kept.details) ? kept.details : detailsFor(useCase).filter((one) => one !== "tiles") };
  });
  const [stop, setStop] = useState(kept.stop === true);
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

  const fields = shownFields(task, checking);
  const formTask: Task = { ...task, fields };
  const invalid: Record<string, string> = {};
  for (const field of fields) {
    if (field.kind !== "number" && field.kind !== "integer") continue;
    const said = typed[field.name];
    if (said === undefined) continue;
    const error = fieldError(field, said);
    if (error && said.trim() !== "") invalid[field.name] = error;
  }
  const args = checking ? checkingCall(task, checking, values) : callOf(task, values, stop);
  const key = callKey(task.name, args);
  const pending = uploading > 0 ? COPY.form.uploading : undefined;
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
  }, [values, pictures, checking, stop]);

  const change = (name: string, value: unknown) => {
    touched.current = true;
    setValues((current) => {
      const next = { ...current };
      if (value === undefined) delete next[name];
      else next[name] = value;
      return next;
    });
  };

  const upload = (field: TaskField, files: File[]) => {
    for (const file of files) {
      setUploading((n) => n + 1);
      setRefusals((current) => {
        const next = { ...current };
        delete next[field.name];
        return next;
      });
      client.uploadPicture(file).then(
        (picture) => {
          setUploading((n) => n - 1);
          setPictures((current) => ({ ...current, [picture.id]: picture }));
          touched.current = true;
          setValues((current) => (field.kind === "pictures" ? { ...current, [field.name]: [...idsOf(current[field.name]), picture.id] } : { ...current, [field.name]: picture.id }));
        },
        (error: unknown) => {
          setUploading((n) => n - 1);
          setRefusals((current) => ({ ...current, [field.name]: error instanceof ApiError ? error.message : String(error) }));
        },
      );
    }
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
    client.start({ action: task.name, arguments: args, handle: forScreen.handle }).then(
      (started) => {
        dropDraft(store, task.name);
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
  };

  const fieldOf = (field: TaskField) => {
    const value = values[field.name];
    switch (field.kind) {
      case "picture":
        return <PictureField key={field.name} field={field} client={client} value={value} pictures={pictures} error={refusals[field.name]} onFiles={(files) => upload(field, files)} onRefused={(said) => setRefusals((current) => ({ ...current, [field.name]: said }))} onClear={() => change(field.name, undefined)} />;
      case "pictures": {
        const ids = idsOf(value);
        return <PicturesField key={field.name} field={field} client={client} value={ids} pictures={pictures} error={refusals[field.name]} onFiles={(files) => upload(field, files)} onRefused={(said) => setRefusals((current) => ({ ...current, [field.name]: said }))} onRemove={(at) => change(field.name, ids.filter((_, index) => index !== at))} />;
      }
      case "artifact":
        return <ArtifactField key={field.name} field={field} value={value} onClear={() => change(field.name, undefined)} />;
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
        return <TextField key={field.name} field={field} value={value} onChange={(text) => change(field.name, text)} />;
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
        <header class="task-form__intro">
          <div class={`task-form__kit tone-text--${tone}`}>
            {`${task.kit ?? COPY.form.kind.tool} · ${kindWord(task)}`.toUpperCase()}
            {mark ? <Badge kind={mark} /> : null}
          </div>
          <h1 class="task-form__title">{task.title ?? task.name}</h1>
          {task.purpose ? <p class="task-form__said">{task.purpose}</p> : null}
          {task.use ? <p class="task-form__use">{task.use}</p> : null}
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
        {plain.map(fieldOf)}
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
  const first = fields.find((field) => field.kind === "picture" || field.kind === "pictures");
  const shownPicture = first ? idsOf(values[first.name])[0] : undefined;
  const uploadFirst = useRef<((files: File[]) => void) | undefined>(undefined);
  uploadFirst.current = first ? (files) => upload(first, files.slice(0, 1)) : undefined;
  useEffect(() => {
    canvas.set({ id: shownPicture, picture: shownPicture ? pictures[shownPicture] : undefined, onFiles: (files) => uploadFirst.current?.(files) });
  }, [shownPicture, pictures]);
  useEffect(() => () => canvas.set({}), []);
  return form;
}

/** What the main column shows: the picture the form in the left panel works on. */
interface Shown {
  id?: string;
  picture?: Picture;
  onFiles?: (files: File[]) => void;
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
  return <TaskCanvas client={client} id={shown.id} picture={shown.picture} onFiles={shown.onFiles} />;
}

/** The main column: the picture the form works on, or where one is dropped to start. */
export function TaskCanvas({ client, id, picture, onFiles }: { client: Client; id?: string; picture?: Picture; onFiles?: (files: File[]) => void }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    if (!id || !IDENTITY.test(id)) return;
    const controller = new AbortController();
    client.blobUrl(artifactPath(id), controller.signal).then(setSrc, () => setSrc(null));
    return () => controller.abort();
  }, [client, id]);
  const size = useMemo(() => (picture?.width && picture.height ? COPY.form.picture.size(picture.width, picture.height) : null), [picture]);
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
  return (
    <div class="task-canvas">
      {size ? <span class="task-canvas__size">{size}</span> : null}
      {src ? <img class="task-canvas__picture" src={src} alt={picture?.name ?? ""} /> : null}
    </div>
  );
}
