// The run page (plan mU, task B3; frames 02, 03, 03b, 04, 05a's Use it, D2.4, D4.03, D4.04):
// a run seen live from its step events, stopped, followed again after a reload, and ended in
// its answer bar. The left panel is the run's inputs, locked, with the dock: Stop while it
// runs, Run again once it has ended. The main column says where the run is (or how it ended,
// with the one thing to do next: Continue, Approve…, Run again, Use it) over the picture.
// The right panel says what it spent so far, or what it made, and its steps. The run
// belongs to the host: the page only follows it (./follow.ts). Every text a run or a person
// gave is put in as text. The result viewer itself (Swipe, layers, zoom) is task B4a's.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { artifactPath, IDENTITY, type Client } from "../../api/client";
import { draftOf, localStore, saveDraft, type Draft } from "../../api/drafts";
import { fetchCard } from "../../api/library";
import { draftFrom, sameDraft, type OpenDraft, type RunRecordView } from "../../api/resume";
import { tasksOf, type Hello, type Prepared, type Task } from "../../api/types";
import { AnswerBar } from "../../components/AnswerBar";
import { Badge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { ErrorCallout } from "../../components/ErrorCallout";
import { kitTone, type Tone } from "../../components/kitTone";
import { OfflineBand } from "../../components/OfflineBand";
import { onMac } from "../../components/TopBar";
import { StepFailed } from "../../components/StepChain";
import { UseIt } from "../../components/UseIt";
import { COPY } from "../../copy/glossary";
import { ago, elapsed, middle, percent } from "../../format";
import { actionOf, isEditing } from "../../shell/keys";
import { amount } from "../../shell/money";
import { hrefOf } from "../../shell/routes";
import { followers, going as goingOf, START, type Followed, type Follower } from "./follow";
import { endBadge, failedStep, lastStep, nothingFound, progressOf, stepsOf, type StepEntry, type StepRow } from "./steps";
import { destinationsOf } from "./useit";
import { RunMore } from "./RunMore";
import { InYourApp } from "./useit/InYourApp";
import { selectDraft } from "../../families/finding/answer";
import { mainOf, ResultFacts, ResultViewer, SaveButton, useResult } from "../result/Result";
import { Viewer } from "../result/Viewer";
import { CommandShown, useCopyCommand } from "../history/command";
import { RunTies } from "../replay/RunTies";

export interface RunProps {
  id: string;
  client: Client;
  hello: Hello | null;
  /** Where the page goes: a draft opened. */
  go?: (href: string) => void;
  /** The time now; a test passes its own. */
  now?: () => number;
}

/** The run's follower, shared with the page's other places while this one shows it. */
function useFollowed(client: Client, id: string): [Followed, Follower | null] {
  const [state, setState] = useState<Followed>(START);
  const [follower, setFollower] = useState<Follower | null>(null);
  useEffect(() => {
    const taken = followers.take(client, id);
    setFollower(taken);
    setState(taken.get());
    const stop = taken.listen(setState);
    return () => {
      stop();
      followers.give(id, taken);
    };
  }, [client, id]);
  return [state, follower];
}

/** The time, again each second while the run goes. */
function useClock(going: boolean, now: () => number): number {
  const [time, setTime] = useState(now);
  useEffect(() => {
    setTime(now());
    if (!going) return;
    const timer = setInterval(() => setTime(now()), 1000);
    return () => clearInterval(timer);
  }, [going]);
  return time;
}

/** What every place of the page works out from the run as followed. */
interface Seen {
  state: Followed;
  task: Task | undefined;
  going: boolean;
  entries: StepEntry[];
  record: RunRecordView | null;
  time: number;
}

function useSeen(props: RunProps): [Seen, Follower | null] {
  const [state, follower] = useFollowed(props.client, props.id);
  const going = goingOf(state.last);
  const time = useClock(going, props.now ?? Date.now);
  const action = state.action ?? state.record?.action ?? null;
  const task = tasksOf(props.hello).find((one) => one.name === action);
  const waiting = task?.kind === "recipe" && Array.isArray(task.tools) ? task.tools : [];
  const entries = useMemo(() => stepsOf(state.heard, waiting, time, going), [state.heard, waiting.join(","), time, going]);
  return [{ state, task, going, entries, record: state.record, time }, follower];
}

function goOf(props: RunProps): (href: string) => void {
  return props.go ?? ((href: string) => (window.location.hash = href));
}

/** A draft kept for its task, then the task's form opened. */
function keep(props: RunProps, draft: Draft, href: string): void {
  saveDraft(localStore(), draft);
  goOf(props)(href);
}

/**
 * The draft a result opens, kept for its task, then the task's form opened. An unrun draft
 * of that task that would run something else is not replaced without a yes: the page asks
 * first (as Home and saved examples do).
 */
function opener(props: RunProps, record: RunRecordView | null, follower: Follower | null) {
  const now = props.now ?? Date.now;
  return (open: OpenDraft | null | undefined, how: "again" | "send" | "continue") => {
    if (!open || !record) return;
    const draft = draftFrom(open, record, how, now(), kitOfTask(props.hello, record.action));
    const href = hrefOf({ name: "kit", kit: open.kit ?? "tools", task: open.task });
    const unrun = draftOf(localStore(), open.task);
    if (unrun && !sameDraft(unrun, draft)) {
      const title = tasksOf(props.hello).find((one) => one.name === open.task)?.title ?? open.title;
      follower?.ask({ title, draft, href });
      return;
    }
    keep(props, draft, href);
  };
}

function kitOfTask(hello: Hello | null, action: string | null): string {
  return tasksOf(hello).find((one) => one.name === action)?.kit ?? "";
}

function toneOfKit(hello: Hello | null, kit: string | null | undefined): Tone {
  return kitTone(Math.max(0, (hello?.kits ?? []).findIndex((one) => one.id === kit)));
}

/** The step a stopped, failed or cancelled run ended at, and the one its Continue starts from. */
function continueStep(record: RunRecordView | null): string | null {
  return record?.continue?.runs[0] ?? null;
}

/** The need of a Continue's preparation that is not approved to receive what it would send. */
function notApproved(next: Prepared | null): { capability: string; backend: string; why: string } | null {
  const missing = (next?.missing ?? []).find((one) => one.kind === "not_approved");
  if (!missing) return null;
  const need = (next?.needs ?? []).find((one) => one.capability === missing.capability);
  return { capability: missing.capability, backend: need?.backend ?? "", why: missing.why };
}

// ---- The left panel: the run's inputs, locked, and the dock. ----

export function RunInputs(props: RunProps) {
  const [seen, follower] = useSeen(props);
  const { state, task, going, record } = seen;
  const open = opener(props, record, follower);
  const args = state.arguments ?? Object.fromEntries((record?.arguments ?? []).map((one) => [one.name, one.value]));
  const fields = task?.fields ?? [];
  const shown = [...fields.filter((field) => args[field.name] !== undefined), ...Object.keys(args).filter((name) => !fields.some((field) => field.name === name) && name !== "until" && name !== "from" && !name.startsWith("from_")).map((name) => ({ name, label: name, kind: "text" as const }))];
  const reserved = state.last?.reserved ?? 0;
  const spent = state.last?.spent ?? 0;
  const stopping = state.stopping || state.last?.state === "stopping";
  const again = record?.again ?? null;
  const runAgain = () => open(again, "again");
  const keys = useRef({ going, stop: () => follower?.cancel(), again: runAgain });
  keys.current = {
    going,
    stop: () => {
      if (!stopping) follower?.cancel();
    },
    again: runAgain,
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A key goes to the run only when nothing else on the page takes it: no field, and no
      // dialog, menu or card open.
      if (event.defaultPrevented || isEditing(event.target) || document.querySelector("[role=dialog], [role=menu], [role=tooltip]")) return;
      if (event.key === "Escape" && keys.current.going) {
        event.preventDefault();
        keys.current.stop();
      } else if (actionOf(event)?.kind === "run" && !keys.current.going) {
        event.preventDefault();
        keys.current.again();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div class="task-form run-inputs">
      <div class="task-form__scroll">
        <header class="task-form__intro">
          {task?.kit ? <div class={`task-form__kit tone-text--${toneOfKit(props.hello, task.kit)}`}>{(props.hello?.kits?.find((kit) => kit.id === task.kit)?.name ?? task.kit).toUpperCase()}</div> : null}
          <h1 class="task-form__title">{task?.title ?? state.action ?? COPY.run.title}</h1>
          {task?.purpose ? <p class="task-form__said">{task.purpose}</p> : null}
        </header>
        <dl class="run-inputs__list" aria-label={COPY.run.inputs}>
          {shown.map((field) => (
            <div class="run-inputs__one" key={field.name}>
              <dt class="task-field__label">{"label" in field && field.label ? field.label : field.name}</dt>
              <dd class="run-inputs__value">
                <Value client={props.client} value={args[field.name]} picture={field.kind === "picture" || field.kind === "pictures"} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <section class="run-dock" aria-label={COPY.form.plan.title}>
        <dl class="run-dock__plan">
          <div class="run-dock__row run-dock__row--total">
            <dt class="run-dock__name">{COPY.run.upTo}</dt>
            <dd class="run-dock__total">{reserved > 0 ? amount(reserved) : COPY.run.free}</dd>
          </div>
        </dl>
        {going ? (
          <>
            <button type="button" class="button button--second run-dock__run run-dock__stop" disabled={stopping} aria-busy={stopping ? "true" : undefined} onClick={() => follower?.cancel()}>
              <span>{stopping ? COPY.run.stopping : COPY.run.stop}</span>
              <span class="run-dock__key">{COPY.run.stopKey}</span>
            </button>
            <p class="run-dock__said">{spent > 0 ? COPY.run.stillCharges(amount(spent)) : COPY.run.locked}</p>
          </>
        ) : (
          <>
            <button type="button" class="button button--second run-dock__run" disabled={!again} onClick={runAgain}>
              <span>{COPY.run.again}</span>
              <span class="run-dock__key">{COPY.form.runKey(onMac())}</span>
            </button>
            <p class="run-dock__said">{COPY.run.againSaid}</p>
          </>
        )}
      </section>
    </div>
  );
}

/** One input's value: a picture by its name and thumbnail, an identity shortened, or the words given. */
function Value({ client, value, picture }: { client: Client; value: unknown; picture: boolean }) {
  const ids = (Array.isArray(value) ? value : [value]).filter((one): one is string => typeof one === "string" && IDENTITY.test(one));
  if (ids.length > 0 && picture) return <>{ids.map((id) => <Picture key={id} client={client} id={id} />)}</>;
  if (ids.length > 0) return <span class="run-inputs__id">{ids.map((id) => middle(id, 24)).join(", ")}</span>;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return <span>{String(value)}</span>;
  return null;
}

function Picture({ client, id }: { client: Client; id: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [name, setName] = useState<string>(middle(id, 20));
  useEffect(() => {
    const controller = new AbortController();
    client.blobUrl(artifactPath(id, 96), controller.signal).then(setSrc, () => setSrc(null));
    fetchCard(client, id).then(
      (card) => card.name && setName(card.name),
      () => undefined,
    );
    return () => controller.abort();
  }, [client, id]);
  return (
    <span class="run-inputs__picture">
      <span class="task-picture__thumb">{src ? <img src={src} alt="" /> : null}</span>
      <span class="run-inputs__name">{name}</span>
    </span>
  );
}

// ---- The main column: where the run is, or how it ended, over the picture. ----

export function RunMain(props: RunProps) {
  const [seen, follower] = useSeen(props);
  const { state, going, entries, record } = seen;
  if (!state.last && state.problem) {
    return (
      <div class="run-main">
        <EmptyState title={`${COPY.run.title} ${middle(props.id, 24)}`} said={state.problem.status === 404 ? COPY.run.notFound : state.problem.message} action={{ label: COPY.run.home, href: hrefOf({ name: "home" }) }} />
      </div>
    );
  }
  const args = state.arguments ?? {};
  const input = pictureOf(seen.task, args, record);
  // While it runs: the picture it was given, and the mask once a step has made one.
  const stepMask = [...entries].reverse().flatMap((entry) => (entry.kind === "step" ? (entry.outputs ?? []) : [])).find((one) => one.type === "mask")?.id ?? null;
  return (
    <div class="run-main">
      {state.lost ? <OfflineBand seconds={null} onTry={() => follower?.retry()} /> : null}
      {state.asking ? <Replacing {...props} asking={state.asking} follower={follower} /> : null}
      {!going && record ? <RunTies client={props.client} record={record} /> : null}
      {!going && !record && state.recordProblem ? (
        <ErrorCallout facts={COPY.run.title} said={COPY.run.recordLost(state.recordProblem)} action={<Button kind="main" onClick={() => follower?.retry()}>{COPY.offline.tryNow}</Button>} />
      ) : going || !record ? (
        <Head seen={seen} />
      ) : (
        <Ended {...props} seen={seen} follower={follower} />
      )}
      {state.problem && state.last ? (
        <p class="task-form__problem run-main__problem" role="alert">
          {state.problem.message}
        </p>
      ) : null}
      <div class="run-main__stage">
        {!going && record ? (
          <ResultViewer client={props.client} record={record} />
        ) : (
          <Viewer key={`${props.id}-live`} client={props.client} shows={{ before: input, after: null, mask: going ? stepMask : null, maskBefore: null, kind: "picture" }} />
        )}
      </div>
    </div>
  );
}

/** A draft that would replace an unrun draft of its task: replaced on a yes, or that draft opened. */
function Replacing(props: RunProps & { asking: NonNullable<Followed["asking"]>; follower: Follower | null }) {
  const { asking } = props;
  const done = () => props.follower?.ask(null);
  return (
    <div class="run-replacing" role="alert">
      <p class="run-replacing__said">{COPY.picked.replacing(asking.title)}</p>
      <Button
        kind="main"
        onClick={() => {
          done();
          keep(props, asking.draft, asking.href);
        }}
      >
        {COPY.picked.replace}
      </Button>
      <Button
        onClick={() => {
          done();
          goOf(props)(asking.href);
        }}
      >
        {COPY.picked.openDraft}
      </Button>
      <Button onClick={done}>{COPY.picked.close}</Button>
    </div>
  );
}

/** The picture a run works on: its first picture input. */
function pictureOf(task: Task | undefined, args: Record<string, unknown>, record: RunRecordView | null): string | null {
  const field = task?.fields?.find((one) => one.kind === "picture") ?? task?.fields?.find((one) => one.kind === "pictures");
  const value = field ? args[field.name] : undefined;
  const id = Array.isArray(value) ? value[0] : value;
  if (typeof id === "string" && IDENTITY.test(id)) return id;
  return record?.inputs.find((one) => one.type === "image")?.id ?? null;
}

/** A running run's head (frames 02 and 03): its badge and how far, how long, the step it is on, and a bar. */
function Head({ seen }: { seen: Seen }) {
  const { state, entries, going, task, time } = seen;
  const loop = task?.kind === "loop";
  const far = progressOf(entries, loop);
  const running = entries.find((entry): entry is StepRow => entry.kind === "step" && entry.state === "running");
  const stopping = state.stopping || state.last?.state === "stopping";
  const first = state.heard.find((line) => !("skipped" in line)) as { at_ms: number } | undefined;
  const took = first ? elapsed(Math.max(0, time - first.at_ms)) : "";
  const badge = going ? <Badge kind="running" detail={stopping ? COPY.run.stopping.replace("…", "") : far.total > 0 ? COPY.run.at(far.at, far.total) : undefined} /> : <Badge kind={endBadge(state.last?.outcome, state.last?.verdict)} />;
  return (
    <section class={`run-head${going ? " run-head--going" : ""}`} aria-label={COPY.run.progress}>
      <div class="run-head__top">
        {badge}
        <span class="run-head__facts">{took}</span>
      </div>
      <p class="run-head__said">{stopping ? COPY.run.stopping : running ? COPY.run.runningStep(running.name) : going ? COPY.run.starting : COPY.run.loading}</p>
      {going ? <Progress share={far.share} label={COPY.run.progress} /> : null}
    </section>
  );
}

/** A bar of how far, or one that only says it is going. */
export function Progress({ share, label }: { share: number | null; label: string }) {
  return share === null ? (
    <span class="run-bar run-bar--going" role="progressbar" aria-label={label} />
  ) : (
    <span class="run-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(share)}>
      <span class="run-bar__fill" style={{ width: `${percent(share)}%` }} />
    </span>
  );
}

/** What an ended run made, in words. */
function madeWords(record: RunRecordView): string {
  const kept = record.outputs.filter((one) => !one.port.startsWith("until_"));
  const of = kept.length > 0 ? kept : record.outputs;
  if (of.length === 0) return COPY.run.makes.none;
  if (of.length === 1) return of[0]!.type === "image" ? COPY.run.makes.picture : of[0]!.type === "mask" ? COPY.run.makes.mask : COPY.run.makes.other(1);
  const types = [...new Set(of.map((one) => one.type))];
  if (types.every((type) => type === "image" || type === "mask")) return types.map((type) => (type === "image" ? COPY.run.makes.picture : COPY.run.makes.mask)).join(" and ");
  return COPY.run.makes.other(of.length);
}

function costWords(record: RunRecordView): string {
  const total = record.cost?.total ?? 0;
  return total > 0 ? amount(total) : COPY.run.nothingSpent;
}

/** An ended run's answer (frames 03b and 04; D4.03): how it came out, and the one thing to do next. */
function Ended(props: RunProps & { seen: Seen; follower: Follower | null }) {
  const { seen } = props;
  const record = seen.record!;
  const open = opener(props, record, props.follower);
  const [using, setUsing] = useState(false);
  const { answer: found } = useResult(props.client, record);
  const answer = record.outcome === "completed" ? found : null;
  const main = record.outcome === "completed" && !record.continue ? mainOf(record, answer) : null;
  const took = record.start_ms && record.end_ms ? elapsed(record.end_ms - record.start_ms) : "";
  const facts = COPY.run.facts(took, costWords(record), ago(record.end_ms ?? seen.time, seen.time));
  const from = continueStep(record);
  const proceed = record.continue && from ? <Button kind="main" onClick={() => open(record.continue, "continue")}>{COPY.run.continueFrom(from)}</Button> : null;
  const again = <Button kind={proceed ? "second" : "main"} disabled={!record.again} onClick={() => open(record.again, "again")}>{COPY.run.again}</Button>;
  const nothing = nothingFound(record);
  const blocked = record.continue?.case === "stopped" ? notApproved(seen.state.next) : null;
  const stepAt = failedStep(record.error?.message) ?? lastStep(seen.entries)?.name ?? "";
  if (nothing) {
    return <ErrorCallout facts={`${stepAt || record.action} · ${COPY.run.nothingFound} · ${costWords(record)}`} said={nothing} details={record.invalid ?? record.error?.message ?? undefined} action={again} />;
  }
  if (blocked) {
    const step = record.continue!.runs[0] ?? blocked.capability;
    return (
      <ErrorCallout
        kind="stopped"
        facts={`${step} · ${COPY.run.nothingSpent}`}
        said={COPY.run.said.egress(blocked.why)}
        action={
          <a class="button button--main" href={hrefOf({ name: "models", focus: { kind: "approve", capability: blocked.capability, backend: blocked.backend } })}>
            {COPY.run.approve(blocked.backend)}
          </a>
        }
      />
    );
  }
  if (record.outcome !== "completed" && record.outcome !== "cancelled") {
    return <ErrorCallout facts={`${stepAt || record.action} · ${costWords(record)}`} said={stepAt ? COPY.run.said.error(stepAt) : COPY.run.said.errorRun} details={record.error?.message ?? record.invalid ?? undefined} action={proceed ?? again} />;
  }
  // A family of task B4b says its own badge: MEASURED, NOT CHECKED, or its verdict's.
  const badge = answer?.badge ?? endBadge(record.outcome, record.verdict?.word);
  const stopped = record.continue?.case === "stopped";
  const said =
    answer && (badge === "done" || badge === answer.badge) && !stopped
      ? answer.said
      : badge === "held"
      ? COPY.run.said.held
      : badge === "failed"
        ? COPY.run.said.failed
        : badge === "not-sure"
          ? COPY.run.said.notSure
          : badge === "cancelled"
            ? COPY.run.said.cancelled
            : stopped && record.continue
              ? COPY.run.said.stoppedAt(record.continue.kept_steps.at(-1) ?? "", record.continue.runs.join(", "))
              : COPY.run.said.done(madeWords(record));
  // Pick what to keep opens select on every mask found (frame D1.4), through the same opener
  // as Use it, so an unrun draft of select is asked about before it is replaced.
  const pickDraft = main?.kind === "pick" ? selectDraft(record, tasksOf(props.hello)) : null;
  return (
    <div class="run-ended">
      <AnswerBar
        outcome={badge}
        detail={stopped && record.continue ? COPY.run.stoppedAt(record.continue.kept_steps.at(-1) ?? "") : undefined}
        facts={facts}
        said={said}
        actions={
          <>
            {proceed ?? (badge === "cancelled" ? again : null)}
            {main && (main.kind === "save-picture" || main.kind === "save-cutout" || main.kind === "save-mask") ? <SaveButton client={props.client} record={record} main={main} /> : null}
            {main?.kind === "pick" && pickDraft ? (
              <Button kind="main" onClick={() => open(pickDraft, "send")}>
                {main.label}
              </Button>
            ) : null}
            {/* Use it on every ended run: In your app applies to any run (task B5b). */}
            <Button kind={main?.kind === "use-it" ? "main" : "second"} pressed={using} onClick={() => setUsing(!using)}>
              {`${COPY.useIt.label} ▾`}
            </Button>
            <RunMore client={props.client} record={record} title={seen.task?.title ?? record.title ?? record.action ?? COPY.run.title} go={goOf(props)} />
          </>
        }
      />
      {using ? <UseItPopover {...props} record={record} onPick={(draft) => open(draft, "send")} /> : null}
    </div>
  );
}

/** Use it › In whizbang (frame 05a): where the result can go, the suggested first; In your app (05b), its calls as code (./useit/). */
function UseItPopover(props: RunProps & { record: RunRecordView; onPick: (draft: OpenDraft) => void }) {
  // With nowhere to send the result, In your app is what Use it offers first.
  const [side, setSide] = useState<"whizbang" | "app">((props.record.send_to ?? []).length > 0 ? "whizbang" : "app");
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState<"all" | "tasks" | "tools">("all");
  const drafts = props.record.send_to ?? [];
  const { suggested, others } = destinationsOf(chip === "tools" ? [] : drafts, props.hello, query);
  const step = (one: (typeof suggested)[number]) => ({
    title: one.task?.title ?? one.draft.title,
    line: one.draft.line ?? one.task?.purpose ?? "",
    tone: toneOfKit(props.hello, one.draft.kit),
    ...(one.needs ? { needs: one.needs } : {}),
    href: hrefOf({ name: "kit", kit: one.draft.kit ?? "tools", task: one.draft.task }),
    onPick: (event: MouseEvent) => {
      event.preventDefault();
      props.onPick(one.draft);
    },
  });
  if (side === "app") {
    return (
      <div class="run-use-it">
        <InYourApp client={props.client} run={props.record.run} onSide={setSide} />
      </div>
    );
  }
  return (
    <div class="run-use-it">
      <UseIt side="whizbang" onSide={setSide} query={query} onQuery={setQuery} chip={chip} onChip={setChip} counts={{ tasks: drafts.length, tools: 0 }} suggested={suggested.map(step)} others={others.map(step)} />
    </div>
  );
}

// ---- The right panel: what it spent or made, and its steps. ----

export function RunSide(props: RunProps) {
  const [seen] = useSeen(props);
  const { state, going, entries, record, time } = seen;
  const steps = entries.filter((entry): entry is StepRow => entry.kind === "step");
  const done = steps.filter((step) => step.state === "done" || step.state === "failed").length;
  const spent = state.last?.spent ?? 0;
  const reserved = state.last?.reserved ?? 0;
  const first = state.heard.find((line) => !("skipped" in line)) as { at_ms: number } | undefined;
  const blocked = !going && record?.continue?.case === "stopped" ? notApproved(state.next) : null;
  const { copied, copy, close } = useCopyCommand(props.client);
  const line = (label: string, value: ComponentChildren) => (
    <div class="run-side__line" key={label}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
  return (
    <div class="run-side">
      <dl class="run-side__facts">
        <div class="run-side__caption">{going || !record ? COPY.run.soFar : COPY.run.result}</div>
        {going || !record ? (
          <>
            {line(COPY.run.spent, spent > 0 ? amount(spent) : COPY.run.nothingYet)}
            {line(COPY.run.upTo, reserved > 0 ? amount(reserved) : COPY.run.free)}
            {reserved > 0 ? <span class="run-bar run-bar--spend" role="meter" aria-label={COPY.run.spentMeter} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(spent / reserved)}><span class="run-bar__fill" style={{ width: `${percent(spent / reserved)}%` }} /></span> : null}
          </>
        ) : (
          <>
            {record.outcome === "completed" ? <ResultFacts client={props.client} record={record} /> : null}
            {line(COPY.run.made, madeWords(record))}
            {(record.cost?.lines ?? []).map((one) => line(COPY.run.costLine(one.capability, one.requests, one.backend), one.free ? COPY.run.free : amount(one.cost)))}
            {line(COPY.run.total, costWords(record))}
            {record.start_ms && record.end_ms ? line(COPY.run.took, elapsed(record.end_ms - record.start_ms)) : null}
            {record.continued ? <p class="run-side__note">{COPY.run.continued(record.continued.run, record.continued.step)}</p> : null}
          </>
        )}
      </dl>
      <div class="run-side__steps">
        <div class="run-side__caption run-side__caption--row">
          <span>{going || !record ? COPY.run.steps(done, steps.length) : COPY.run.howItGot(steps.length)}</span>
          <span>{first ? elapsed(Math.max(0, (going ? time : (state.heard.at(-1) as { at_ms?: number } | undefined)?.at_ms ?? time) - first.at_ms)) : ""}</span>
        </div>
        {entries.length === 0 ? <p class="run-side__note">{going ? COPY.run.waitingFirst : COPY.run.noSteps}</p> : <StepList entries={entries} />}
        {blocked ? (
          <StepFailed
            number={steps.length + 1}
            name={record?.continue?.runs[0] ?? blocked.capability}
            said={COPY.run.said.egress(blocked.why)}
            action={{ label: COPY.run.approve(blocked.backend), href: hrefOf({ name: "models", focus: { kind: "approve", capability: blocked.capability, backend: blocked.backend } }) }}
          />
        ) : null}
      </div>
      <div class="run-side__foot">
        {going ? (
          COPY.run.leave
        ) : (
          <>
            <a href={hrefOf({ name: "report", id: props.id })}>{COPY.run.report}</a>
            {record ? (
              <button type="button" class="run-side__copy" onClick={() => copy(props.id)}>
                {COPY.command.copy}
              </button>
            ) : null}
          </>
        )}
      </div>
      {copied && !going ? <CommandShown copied={copied} onClose={close} /> : null}
    </div>
  );
}

const GLYPH: Record<StepRow["state"], string> = { done: "✓", failed: "✕", running: "◐", waiting: "○" };

/** A run's steps: done, failed, running (how long so far, and a bar that only says it is going), waiting; a loop's attempt dividers; gaps. */
export function StepList({ entries }: { entries: StepEntry[] }) {
  return (
    <ol class="run-steps" aria-label={COPY.run.stepsLabel}>
      {entries.map((entry) => {
        if (entry.kind === "attempt") {
          return (
            <li class="run-steps__attempt" role="separator" key={entry.key}>
              {COPY.run.attempt(entry.number, entry.change)}
            </li>
          );
        }
        if (entry.kind === "skipped") {
          return (
            <li class="run-steps__skipped" key={entry.key}>
              {COPY.run.skipped(entry.count)}
            </li>
          );
        }
        const figures = [entry.state === "waiting" ? COPY.run.state.waiting : COPY.run.state[entry.state], entry.ms === undefined ? null : elapsed(entry.ms), entry.where ?? null].filter(Boolean).join(" · ");
        return (
          <li class={`run-steps__step run-steps__step--${entry.state}`} data-state={entry.state} key={entry.key}>
            <span class="run-steps__glyph" aria-hidden="true">
              {GLYPH[entry.state]}
            </span>
            <span class="run-steps__words">
              <span class="run-steps__name">{entry.name}</span>
              <span class="run-steps__figures">{figures}</span>
              {entry.note ? <span class="run-steps__note">{entry.note}</span> : null}
            </span>
            {entry.state === "running" ? <Progress share={null} label={`${entry.name} ${COPY.run.state.running}`} /> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** The whole page in one tree: the three places as the shell lays them out, for a test. */
export function RunPage(props: RunProps) {
  return (
    <div class="run-page">
      <RunInputs {...props} />
      <RunMain {...props} />
      <RunSide {...props} />
    </div>
  );
}
