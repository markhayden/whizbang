// Chain replay (plan mU, task B9a; frame D3.9, its mask view as D1.1b draws one): a bundle's
// chain replayed one ordinary run a step. The left panel is the current step's draft: what
// it is given, each linked input bound to the new run of the step before beside the one
// recorded, and Run, which runs that step alone, its cost reviewed first; Stop the chain; or
// the draft opened in its task's form to change anything. The main column shows the step's
// picture, and a linked mask now against the one recorded. The right panel is the chain's
// steps and their states. A link whose output count changed stops the chain there, and the
// step says why. Every word a bundle holds is put in as text.
import { useEffect, useState } from "preact/hooks";
import { ApiError, artifactPath, IDENTITY, type Client } from "../../api/client";
import { localStore, saveDraft } from "../../api/drafts";
import { tasksOf, type Hello, type Prepared, type Task, type TaskField } from "../../api/types";
import { StepFailed } from "../../components/StepChain";
import { COPY } from "../../copy/glossary";
import { middle } from "../../format";
import { amount, type SpendAnswer } from "../../shell/money";
import { hrefOf } from "../../shell/routes";
import { bundleChain, callOfStep, currentStep, draftOfStep, saveChain, saveFile, sizeWords, stepStates, titlesOf, leftOf, whyNotStart, withRun, type Binding, type Left, type OpenedStep, type StepState } from "../bundles/bundling";
import { Viewer } from "../result/Viewer";
import { giveSession, NOTHING, takeSession, type ChainSession, type ChainState } from "./session";

export interface ChainProps {
  client: Client;
  hello: Hello | null;
  digest: string;
  /** Where the page goes; a test passes its own. */
  go?: (href: string) => void;
  now?: () => number;
}

function useChain(client: Client, digest: string): [ChainState, ChainSession | null] {
  const [state, setState] = useState<ChainState>(NOTHING);
  const [session, setSession] = useState<ChainSession | null>(null);
  useEffect(() => {
    const taken = takeSession(client, digest);
    setSession(taken);
    setState(taken.get());
    const stop = taken.listen(setState);
    return () => {
      stop();
      giveSession(digest, taken);
    };
  }, [client, digest]);
  return [state, session];
}

const goOf = (props: ChainProps) => props.go ?? ((href: string) => (window.location.hash = href));

/** The chain's name as the steps' list heads it: its first step's task. */
function nameOf(state: ChainState, digest: string): string {
  const first = state.bundle?.steps[0];
  return first?.title ?? first?.action ?? middle(digest, 18);
}

function taskOfStep(hello: Hello | null, opened: OpenedStep | null): Task | undefined {
  const name = opened?.task ?? opened?.step.action;
  return tasksOf(hello).find((one) => one.name === name);
}

/** The identities a value names. */
const idsOf = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).filter((one): one is string => typeof one === "string" && IDENTITY.test(one));

// ---- The left panel: the step's draft and its dock. ----

export function ChainDraft(props: ChainProps) {
  const [state, session] = useChain(props.client, props.digest);
  const { bundle, place, opened, problem } = state;
  const go = goOf(props);
  const now = props.now ?? Date.now;
  const [plan, setPlan] = useState<Prepared | null>(null);
  const [planProblem, setPlanProblem] = useState<string | null>(null);
  const [left, setLeft] = useState<Left>({ state: "reading" });
  const [starting, setStarting] = useState(false);
  const [startProblem, setStartProblem] = useState<string | null>(null);
  const draft = opened && !opened.stopped ? opened : null;
  const task = taskOfStep(props.hello, draft);
  // The step's call as it stands, its cost reviewed before Run is offered.
  useEffect(() => {
    setPlan(null);
    setPlanProblem(null);
    if (!draft) return;
    let live = true;
    props.client.prepare(draft.task ?? draft.step.action, callOfStep(draft)).then(
      (answer) => live && setPlan(answer),
      (error: unknown) => live && setPlanProblem(error instanceof ApiError ? error.message : String(error)),
    );
    props.client.request<SpendAnswer>("GET", "/api/spend").then(
      (answer) => live && setLeft(leftOf(answer)),
      () => live && setLeft({ state: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [draft]);
  if (!bundle || !place) {
    return (
      <div class="chain-draft">
        <div class="chain-draft__scroll">
          <p class={problem ? "chain-draft__problem" : "chain-draft__line"} role={problem ? "alert" : undefined}>
            {problem ?? COPY.chainReplay.reading}
          </p>
        </div>
      </div>
    );
  }
  const name = nameOf(state, props.digest);
  const step = currentStep(place);
  if (place.stopped || step === null) {
    return (
      <div class="chain-draft">
        <div class="chain-draft__scroll">
          <h1 class="chain-draft__title">{COPY.chainReplay.title(name)}</h1>
          <p class="chain-draft__said">{place.stopped ? COPY.chainReplay.stoppedHere : COPY.chainReplay.done}</p>
        </div>
        <div class="chain-draft__dock">
          {place.stopped ? (
            <button type="button" class="button button--main" onClick={() => session?.goOn()}>
              {COPY.chainReplay.goOn}
            </button>
          ) : (
            <NewChain client={props.client} runs={place.runs} />
          )}
        </div>
      </div>
    );
  }
  if (!draft) {
    return (
      <div class="chain-draft">
        <div class="chain-draft__scroll">
          <h1 class="chain-draft__title">{COPY.chainReplay.title(name)}</h1>
          <p class={problem ? "chain-draft__problem" : "chain-draft__line"} role={problem ? "alert" : undefined}>
            {problem ?? (opened?.stopped ? COPY.chainReplay.stopsAt(step + 1) : COPY.chainReplay.opening(step + 1))}
          </p>
        </div>
        <div class="chain-draft__dock">
          <button type="button" class="chain-draft__quiet" onClick={() => session?.stop()}>
            {COPY.chainReplay.stop}
          </button>
        </div>
      </div>
    );
  }
  const fields = task?.fields ?? [];
  const values = draft.values ?? {};
  const shown = Object.keys(values).filter((one) => values[one] !== undefined && values[one] !== null && values[one] !== "");
  const differs = draft.bindings.some((one) => one.differs);
  const bound = plan?.bound ?? 0;
  const cost = bound > 0 ? COPY.chainReplay.upTo(amount(bound)) : COPY.chainReplay.free;
  const why = whyNotStart(plan, planProblem, left, {
    reviewing: COPY.chainReplay.preparing,
    noReview: planProblem ?? COPY.replayRun.noReview,
    notReady: COPY.replayRun.notReady,
    noBound: COPY.chainReplay.noBound,
    noLeft: COPY.chainReplay.noLeft,
    over: (cost, rest) => COPY.chainReplay.over(amount(cost), amount(rest)),
  });
  const run = () => {
    if (!plan?.handle || why !== null || starting) return;
    setStarting(true);
    setStartProblem(null);
    props.client.start({ action: draft.task ?? draft.step.action, arguments: callOfStep(draft), handle: plan.handle, replay: { bundle: props.digest, step } }).then(
      (started) => {
        // Kept as the chain's place, so its run page and a reopened tab find the step's run.
        saveChain(localStore(), withRun(place, step, started.run, now()));
        go(hrefOf({ name: "run", id: started.run }));
      },
      (error: unknown) => {
        setStarting(false);
        setStartProblem(error instanceof ApiError ? error.message : String(error));
      },
    );
  };
  const change = () => {
    const made = draftOfStep(draft, props.digest, now(), titlesOf(bundle));
    saveDraft(localStore(), made);
    go(hrefOf({ name: "kit", kit: made.kit || task?.kit || "tools", task: made.task }));
  };
  return (
    <div class="chain-draft">
      <div class="chain-draft__scroll">
        <header>
          <h1 class="chain-draft__title">{draft.step.title ?? task?.title ?? draft.step.action}</h1>
          <p class="chain-draft__line">{COPY.chainReplay.draft(step + 1, name)}</p>
        </header>
        {shown.map((field) => (
          <Input key={field} client={props.client} field={fields.find((one) => one.name === field)} name={field} value={values[field]} bindings={draft.bindings} />
        ))}
        <p class="chain-draft__said">{differs ? COPY.chainReplay.saidDiffers((draft.bindings.find((one) => one.differs)?.from.step ?? 0) + 1) : COPY.chainReplay.saidSame}</p>
        {why && why !== COPY.chainReplay.preparing ? (
          <p class="chain-draft__problem" role="alert">
            {why}
          </p>
        ) : null}
        {startProblem ? (
          <p class="chain-draft__problem" role="alert">
            {startProblem}
          </p>
        ) : null}
      </div>
      <div class="chain-draft__dock">
        <button type="button" class="button button--main chain-draft__run" disabled={!plan?.handle || why !== null || starting} aria-busy={starting ? "true" : undefined} onClick={run}>
          {plan ? COPY.chainReplay.run(step + 1, cost) : COPY.chainReplay.preparing}
        </button>
        <button type="button" class="chain-draft__quiet" onClick={change}>
          {COPY.chainReplay.change}
        </button>
        <button type="button" class="chain-draft__quiet" onClick={() => session?.stop()}>
          {COPY.chainReplay.stop}
        </button>
      </div>
    </div>
  );
}

/** One input of the step: a picture or a mask with where it came from, or the words and numbers given. */
function Input({ client, field, name, value, bindings }: { client: Client; field: TaskField | undefined; name: string; value: unknown; bindings: Binding[] }) {
  const ids = idsOf(value);
  const label = field?.label ?? name;
  if (ids.length === 0) {
    return (
      <div class="chain-input" data-field={name}>
        <span class="chain-input__label">{label}</span>
        <p class="chain-input__value">{typeof value === "object" ? JSON.stringify(value) : String(value)}</p>
      </div>
    );
  }
  const binding = bindings.find((one) => one.port === name || ids.includes(one.now));
  return (
    <div class="chain-input" data-field={name}>
      <span class="chain-input__label">
        {label}
        {binding ? <span class="chain-input__linked">{` ${COPY.chainReplay.linked(binding.from.step + 1)}`}</span> : null}
      </span>
      <div class={`chain-input__box${binding?.differs ? " chain-input__box--differs chain-binding--differs" : ""}`}>
        {ids.map((id) => (
          <div class="chain-input__row" key={id}>
            <Thumb client={client} id={id} />
            <span class="chain-input__words">
              <span class="chain-input__name">{binding ? COPY.chainReplay.fromRun(binding.from.port, middle(binding.run, 14), binding.from.step + 1) : middle(id, 24)}</span>
              {binding ? null : <span class="chain-input__said">{`${COPY.chainReplay.fromBundle} · ${COPY.chainReplay.same}`}</span>}
            </span>
          </div>
        ))}
        {binding ? (
          <div class="chain-input__differs">
            <span class={binding.differs ? "chain-input__differs-title" : undefined}>{binding.differs ? COPY.chainReplay.differs : COPY.chainReplay.same}</span>
            <span>{COPY.chainReplay.now(middle(binding.now, 18))}</span>
            <span>{COPY.chainReplay.recorded(middle(binding.recorded, 18))}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Thumb({ client, id }: { client: Client; id: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    client.blobUrl(artifactPath(id, 96), controller.signal).then(setSrc, () => setSrc(null));
    return () => controller.abort();
  }, [client, id]);
  return src ? <img class="chain-input__thumb" src={src} alt="" /> : <span class="chain-input__thumb" />;
}

/** Bundle the new chain: its runs, written as one file, its exact size said once written. */
function NewChain({ client, runs }: { client: Client; runs: Array<string | null> }) {
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const ran = runs.filter((one): one is string => typeof one === "string");
  const write = () => {
    const name = `chain-${ran[0] ?? "runs"}.whizbang-bundle`;
    setSaid(null);
    setProblem(null);
    bundleChain(client, ran).then(
      (blob) => {
        saveFile(blob, name);
        setSaid(COPY.chainReplay.saved(name, ran.length, sizeWords(blob.size)));
      },
      (error: unknown) => setProblem(error instanceof ApiError ? error.message : String(error)),
    );
  };
  return (
    <>
      <button type="button" class="button button--second" onClick={write}>
        {COPY.chainReplay.bundleNew}
      </button>
      {said ? (
        <p class="chain-draft__line" role="status">
          {said}
        </p>
      ) : null}
      {problem ? (
        <p class="chain-draft__problem" role="alert">
          {problem}
        </p>
      ) : null}
    </>
  );
}

// ---- The main column: the step's picture, and a linked mask now against the one recorded. ----

export function ChainMain(props: ChainProps) {
  const [state] = useChain(props.client, props.digest);
  const { place, opened } = state;
  const step = place ? currentStep(place) : null;
  if (opened?.stopped && step !== null) {
    return (
      <div class="chain-main">
        <div class="chain-main__stage">
          <div class="chain-main__card">
            <StepFailed
              number={step + 1}
              name={state.bundle?.steps[step]?.title ?? opened.step.title ?? opened.step.action}
              said={opened.stopped.why}
              {...(opened.stopped.run ? { action: { label: COPY.chainReplay.openRun(middle(opened.stopped.run, 14)), href: hrefOf({ name: "run", id: opened.stopped.run }) } } : {})}
            />
          </div>
        </div>
      </div>
    );
  }
  const draft = opened && !opened.stopped ? opened : null;
  if (!draft) return <div class="chain-main"><div class="chain-main__stage" /></div>;
  const task = taskOfStep(props.hello, draft);
  const fields = task?.fields ?? [];
  const values = draft.values ?? {};
  const kindOf = (name: string) => fields.find((one) => one.name === name);
  const isMask = (name: string) => kindOf(name)?.artifact === "mask";
  const linked = draft.bindings.find((one) => isMask(one.port)) ?? draft.bindings[0] ?? null;
  const picture = Object.keys(values)
    .filter((name) => !draft.bindings.some((one) => one.port === name) && !isMask(name))
    .flatMap((name) => idsOf(values[name]))[0] ?? null;
  const mask = linked && isMask(linked.port);
  const shows = {
    before: picture ?? (linked && !mask ? linked.now : null),
    after: linked && !mask && picture ? linked.now : null,
    mask: mask ? linked.now : null,
    maskBefore: mask && linked.differs ? linked.recorded : null,
    kind: mask ? ("mask" as const) : ("picture" as const),
  };
  return (
    <div class="chain-main">
      {linked ? (
        <div class="chain-main__bar">
          <span class="chain-main__keys-inline">
            <span class="chain-main__key chain-main__key--now">{COPY.chainReplay.nowKey(middle(linked.run, 12))}</span>{" "}
            <span class="chain-main__key chain-main__key--recorded">{COPY.chainReplay.recordedKey(middle(linked.recorded, 14))}</span>
          </span>
          <span class="chain-steps__count">{mask ? COPY.chainReplay.maskNow : COPY.chainReplay.picture}</span>
        </div>
      ) : null}
      <div class="chain-main__view">
        <Viewer key={`${props.digest}-${draft.step.index}`} client={props.client} shows={shows} />
      </div>
    </div>
  );
}

// ---- The right panel: the chain's steps and their states. ----

/** A step's line under its name, by its state. */
function lineOf(state: StepState, at: number, run: string | null, recorded: string, inputs: Array<{ from: { step: number; port: string } | null }>, bindings: Binding[]): string {
  const said = COPY.chainReplay.stateWords[state];
  if (state === "ended" && run) return [said, middle(run, 14), COPY.chainReplay.was(middle(recorded, 14))].join(" · ");
  if (state === "review") {
    const changed = bindings.filter((one) => one.differs).map((one) => COPY.chainReplay.portDiffers(one.port));
    return [said, ...changed].join(" · ");
  }
  const takes = inputs.find((input) => input.from && input.from.step < at)?.from;
  return takes ? [said, COPY.chainReplay.takes(takes.step + 1, takes.port)].join(" · ") : said;
}

export function ChainSteps(props: ChainProps) {
  const [state] = useChain(props.client, props.digest);
  const { bundle, place, opened } = state;
  if (!bundle || !place) return <div class="chain-steps" />;
  const states = stepStates(place, !!opened?.stopped);
  const ended = place.runs.filter(Boolean).length;
  return (
    <div class="chain-steps">
      <header class="chain-steps__head">
        <h2 class="chain-steps__title">{COPY.chainReplay.title(nameOf(state, props.digest))}</h2>
        <span class="chain-steps__count">{COPY.chainReplay.ended(ended, bundle.steps.length)}</span>
      </header>
      <ol class="chain-steps__list">
        {bundle.steps.map((step, at) => {
          const stepState = states[at] ?? "waiting";
          const run = place.runs[at] ?? null;
          const words = (
            <span class="chain-step__words">
              <span class="chain-step__name">{`${at + 1} · ${step.title ?? step.action ?? ""}`}</span>
              <span class="chain-step__line">{lineOf(stepState, at, run, step.run, step.inputs, stepState === "review" ? (opened?.bindings ?? []) : [])}</span>
            </span>
          );
          return (
            <li class={`chain-step chain-step--${stepState}`} data-state={stepState} key={at}>
              <span class="chain-step__mark" aria-hidden="true">
                {stepState === "ended" ? "✓" : at + 1}
              </span>
              {run ? (
                <a class="chain-step__open" href={hrefOf({ name: "run", id: run })}>
                  {words}
                </a>
              ) : (
                words
              )}
            </li>
          );
        })}
      </ol>
      <footer class="chain-steps__foot">
        <span class="chain-steps__legend">{COPY.chainReplay.legend}</span>
        <span class="chain-steps__tags">
          {(["review", "ended", "stopped", "blocked"] as const).map((one) => (
            <span class={`chain-tag chain-tag--${one}`} key={one}>
              {COPY.chainReplay.states[one]}
            </span>
          ))}
        </span>
        <p class="chain-steps__said">{COPY.chainReplay.foot}</p>
      </footer>
    </div>
  );
}
