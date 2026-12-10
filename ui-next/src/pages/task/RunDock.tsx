// The run dock at the foot of the form (frame 01; D4.05; O1-14, 39): what the call needs,
// by need, with each need's figures and the most it may hold while it runs; a loop's
// attempts as asked and as the allowance lets them run; "checking" while it is prepared
// again (the plan shown faded, and said to be busy); a need that is not ready said so, with
// why, neither local nor free. Then Run: the plain button for a free run, and the bound cost
// review (fits, over what's left) for a paid one, whose Run says the price.
import { RunDockCost } from "../../components/RunDockCost";
import { COPY } from "../../copy/glossary";
import { onMac } from "../../components/TopBar";
import { amount } from "../../shell/money";
import { boughtWords, type PlanNeed } from "./form";

/** The words of one need's figures: "17 req · free", "3 × ≤ $0.04", "1 × $0.002", "not ready". */
export function needFigures(need: PlanNeed): string {
  const words = COPY.form.plan;
  if (need.ready === false) return words.notReady;
  if (need.local || need.each === 0) return words.local(need.requests);
  return words.paid(need.requests, amount(need.each));
}

export interface RunDockProps {
  needs: PlanNeed[];
  /** The total bound of the call: what is held while it runs; null before any plan. */
  bound: number | null;
  attempts?: { asked: number; allowed: number } | null;
  /** The call is being prepared again, after a change. */
  stale?: boolean;
  /**
   * What is shown is the preparation of another call than the one on screen, and none is
   * being made: a field holds a value it does not take, or the preparation failed. Shown
   * faded, as a stale one, but not said to be busy.
   */
  unmatched?: boolean;
  /** False when the call cannot run as prepared: nothing is held, and nothing is free. */
  ready?: boolean;
  /** Why Run cannot be pressed, or null when it can. */
  why: string | null;
  /** What is left of the allowance and the allowance, when the books were read. */
  spend?: { left: number; allowance: number } | null;
  onRun?: () => void;
  onFewer?: () => void;
  onAllowance?: () => void;
  /** A need not ready is said on the form above, with its way out: its reason is not said again here. */
  whySaidAbove?: boolean;
  /** Whether the keys are a Mac's: ⌘↵, else Ctrl+↵. */
  mac?: boolean;
}

export function RunDock({ mac = onMac(), ...props }: RunDockProps) {
  const words = COPY.form.plan;
  const ready = props.ready !== false;
  const bound = props.bound ?? 0;
  const paid = ready && props.why === null && bound > 0 && props.spend;
  return (
    <section class="run-dock" aria-label={words.title} aria-busy={props.stale ? "true" : undefined} data-unmatched={props.unmatched ? "true" : undefined}>
      <dl class="run-dock__plan">
        {props.needs.map((need) => (
          <div class="run-dock__row" key={`${need.capability}:${need.backend}:${need.model ?? ""}`}>
            <dt class="run-dock__name">
              {need.capability}
              <span class="run-dock__backend">
                {" · "}
                {need.backend}
                {need.model ? ` ${need.model}` : ""}
              </span>
            </dt>
            <dd class="run-dock__figures">{needFigures(need)}</dd>
            {need.ready === false && need.why && !props.whySaidAbove ? <dd class="run-dock__why">{need.why}</dd> : null}
          </div>
        ))}
        {props.attempts ? (
          <div class="run-dock__row">
            <dt class="run-dock__name">{words.attempts}</dt>
            <dd class="run-dock__figures">{words.attemptWords(props.attempts.asked, props.attempts.allowed, ready)}</dd>
          </div>
        ) : null}
        <div class="run-dock__row run-dock__row--total">
          <dt class="run-dock__name">{words.upTo}</dt>
          <dd class="run-dock__total">{!ready ? words.notReady : props.bound === null ? words.none : bound === 0 ? words.free : amount(bound)}</dd>
        </div>
      </dl>
      {paid && props.spend ? (
        <RunDockCost
          atMost={bound}
          what={boughtWords(props.needs)}
          left={props.spend.left}
          allowance={props.spend.allowance}
          fewer={props.attempts && props.attempts.allowed < props.attempts.asked && props.attempts.allowed > 0 ? props.attempts.allowed : undefined}
          onRun={props.onRun}
          onFewer={props.onFewer}
          onAllowance={props.onAllowance}
        />
      ) : (
        <>
          <button type="button" class="button button--main run-dock__run" disabled={props.why !== null} aria-describedby={props.why !== null ? "run-dock-why" : undefined} onClick={props.onRun}>
            <span>{COPY.form.run}</span>
            <span class="run-dock__key">{COPY.form.runKey(mac)}</span>
          </button>
          {props.why !== null ? (
            <p class="run-dock__said" id="run-dock-why" role="status">
              {props.why}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
