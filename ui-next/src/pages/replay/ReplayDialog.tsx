// Replay… (plan mU, task B9a; frame D3.8, A): a new run, compared with this one. Offline,
// every model's answer is the one the run recorded and nothing is called or spent; live,
// under the config as it is now, its cost reviewed first as any paid run's, and held to it.
// A live replay whose worst case is over what is left of the allowance never starts (D4.05),
// nor one whose cost could not be reviewed. The host's refusal is said in its own words.
import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError, newRequestId, type Client } from "../../api/client";
import type { OpenDraft } from "../../api/resume";
import type { Prepared } from "../../api/types";
import { useModal } from "../../components/modal";
import { fits } from "../../components/RunDockCost";
import { COPY } from "../../copy/glossary";
import { amount, type SpendAnswer } from "../../shell/money";
import { callOfStep, startReplay } from "../bundles/bundling";

export interface ReplayDialogProps {
  client: Client;
  run: string;
  /** The run's task, as a person reads it. */
  title: string;
  /** The draft Run again gives: the call a live replay's cost is reviewed from. */
  again: Pick<OpenDraft, "task" | "values" | "kept" | "job_of"> | null;
  onStarted: (run: string) => void;
  onCancel: () => void;
}

/** Why a live replay cannot start, or null when it can: its cost reviewed, ready, and within what is left. */
export function whyNotLive(plan: Prepared | null, problem: string | null, left: number | null): string | null {
  if (problem) return COPY.replayRun.noReview;
  if (!plan) return COPY.replayRun.reviewing;
  if (!plan.ready || !plan.handle) return plan.why ?? COPY.replayRun.notReady;
  const bound = plan.bound ?? 0;
  if (bound > 0 && left !== null && !fits(bound, left)) return COPY.replayRun.over(amount(bound), amount(left));
  return null;
}

export function ReplayDialog(props: ReplayDialogProps) {
  const [live, setLive] = useState(false);
  const [plan, setPlan] = useState<Prepared | null>(null);
  const [planProblem, setPlanProblem] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [requestId] = useState(() => newRequestId());
  const root = useRef<HTMLElement>(null);
  useModal(root, props.onCancel, true, ".replay-dialog__foot .button--main");
  // The cost is reviewed once Live is picked: the call Run again would make, prepared.
  useEffect(() => {
    if (!live || plan || planProblem) return;
    if (!props.again) {
      setPlanProblem(COPY.replayRun.noReview);
      return;
    }
    let current = true;
    props.client.prepare(props.again.task, callOfStep(props.again)).then(
      (answer) => current && setPlan(answer),
      (error: unknown) => current && setPlanProblem(error instanceof ApiError ? error.message : String(error)),
    );
    props.client.request<SpendAnswer>("GET", "/api/spend").then(
      (answer) => current && setLeft(answer && answer.allowance !== null ? answer.left : null),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [live]);
  const bound = plan?.bound ?? 0;
  const cost = bound > 0 ? COPY.replayRun.upTo(amount(bound)) : COPY.replayRun.free;
  const liveWhy = live ? whyNotLive(plan, planProblem, left) : null;
  const start = () => {
    if (starting || liveWhy !== null) return;
    setStarting(true);
    setProblem(null);
    startReplay(props.client, props.run, live, requestId, live ? (plan?.handle ?? undefined) : undefined).then(
      (started) => props.onStarted(started.run),
      (error: unknown) => {
        setStarting(false);
        setProblem(error instanceof ApiError ? error.message : String(error));
      },
    );
  };
  return (
    <section ref={root} class="replay-dialog" role="dialog" aria-modal="true" aria-labelledby="replay-dialog-title" tabIndex={-1}>
      <header class="replay-dialog__head">
        <h2 class="replay-dialog__title" id="replay-dialog-title">
          {COPY.replayRun.title(props.title)}
        </h2>
        <p class="replay-dialog__line">{COPY.replayRun.line(props.run)}</p>
      </header>
      <div class="replay-dialog__modes" role="radiogroup" aria-label={COPY.replayRun.how}>
        <label class={`replay-mode${live ? "" : " replay-mode--on"}`}>
          <input type="radio" name="replay-mode" checked={!live} onChange={() => setLive(false)} />
          <span class="replay-mode__words">
            <span class="replay-mode__name">
              {COPY.replayRun.offline} <span class="replay-mode__free">{COPY.replayRun.free}</span>
            </span>
            <span class="replay-mode__said">{COPY.replayRun.offlineSaid}</span>
          </span>
        </label>
        <label class={`replay-mode${live ? " replay-mode--on" : ""}`}>
          <input type="radio" name="replay-mode" checked={live} onChange={() => setLive(true)} />
          <span class="replay-mode__words">
            <span class="replay-mode__name">
              {COPY.replayRun.live} <span class="replay-mode__cost">{plan ? cost : COPY.replayRun.mayCost}</span>
            </span>
            <span class="replay-mode__said">{COPY.replayRun.liveSaid}</span>
          </span>
        </label>
      </div>
      {live && plan ? (
        <div class="replay-dialog__cost" role="group" aria-label={COPY.replayRun.reviewed}>
          <p class="replay-dialog__cost-title">{COPY.replayRun.reviewed}</p>
          {(plan.needs ?? []).map((need) => (
            <p class="replay-dialog__need" key={`${need.capability}-${need.backend}`}>
              {COPY.replayRun.need(need.capability, need.backend, need.model ?? null, need.local || need.bound === 0 ? COPY.replayRun.free : COPY.replayRun.upTo(amount(need.bound)))}
            </p>
          ))}
        </div>
      ) : null}
      {liveWhy && liveWhy !== COPY.replayRun.reviewing ? (
        <p class="replay-dialog__why" role="alert">
          {liveWhy}
        </p>
      ) : null}
      {problem ? (
        <p class="replay-dialog__why" role="alert">
          {problem}
        </p>
      ) : null}
      <footer class="replay-dialog__foot">
        <button type="button" class="button button--second" onClick={props.onCancel}>
          {COPY.replayRun.cancel}
        </button>
        <button type="button" class="button button--main" disabled={starting || liveWhy !== null} aria-busy={starting ? "true" : undefined} onClick={start}>
          {live ? COPY.replayRun.replayLive(cost) : COPY.replayRun.replayOffline}
        </button>
      </footer>
    </section>
  );
}
