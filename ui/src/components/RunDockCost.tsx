// A paid run's cost in the run dock, before Run (C1.0, 5; frame D4.05): the most it can cost
// and what for, what it sends and where, and what is left of the allowance. When the worst
// case fits, Run says the price; when it is over what's left, Run is not offered and the dock
// says by how much, with the two ways out. A run is admitted only when its worst case fits
// (spec section 5, "Money"; SPEC.md section 6), however little it usually costs.
import { COPY } from "../copy/glossary";
import { amount } from "../shell/money";

export interface RunDockCostProps {
  /** The most it can cost, US dollars. */
  atMost: number;
  /** What that buys: "1 fill", "3 fills, 48 judge calls". */
  what: string;
  /** "picture + mask to fal". */
  sends?: string;
  /** What is left of the allowance now, US dollars. */
  left: number;
  allowance: number;
  /** What the last run of this task cost, said when the worst case does not fit. */
  last?: number;
  /** The attempts a run that fits would be cut to, if a loop can be. */
  fewer?: number;
  onRun?: () => void;
  onFewer?: () => void;
  onAllowance?: () => void;
}

const micros = (usd: number) => Math.round(usd * 1_000_000);

/** Whether the worst case fits in what is left; to the millionth, as the books count. */
export function fits(atMost: number, left: number): boolean {
  return micros(atMost) <= micros(left);
}

/** One sum less another, taken in millionths as the books count, so that equal sums leave $0.00 and never a float's crumb. */
export function less(from: number, take: number): number {
  return (micros(from) - micros(take)) / 1_000_000;
}

export function RunDockCost({ atMost, what, sends, left, allowance, last, fewer, onRun, onFewer, onAllowance }: RunDockCostProps) {
  const most = amount(atMost);
  const ok = fits(atMost, left);
  const line = (label: string, value: string, tone?: string) => (
    <div class="dock-cost__line">
      <dt>{label}</dt>
      <dd class={tone}>{value}</dd>
    </div>
  );
  return (
    <section class={`dock-cost${ok ? "" : " dock-cost--over"}`} aria-label={ok ? COPY.dock.fits : COPY.dock.over}>
      <div class="dock-cost__place">{ok ? COPY.dock.fits : COPY.dock.over}</div>
      <dl class="dock-cost__lines">
        {line(COPY.dock.atMost, `${most} · ${what}`, "dock-cost__figure")}
        {ok && sends ? line(COPY.dock.sends, sends) : null}
        {ok
          ? line(COPY.dock.leftAfter, COPY.dock.of(amount(less(left, atMost)), amount(allowance, true)), "dock-cost__figure")
          : line(COPY.dock.left, COPY.dock.short(amount(left), amount(less(atMost, left))), "dock-cost__figure dock-cost__short")}
      </dl>
      {ok ? (
        <button type="button" class="button button--main dock-cost__run" onClick={onRun}>
          {COPY.dock.run(most)}
        </button>
      ) : (
        <>
          {last !== undefined ? <p class="dock-cost__usually">{COPY.dock.usually(amount(last))}</p> : null}
          <div class="dock-cost__ways">
            {fewer !== undefined ? (
              <button type="button" class="button button--second" onClick={onFewer}>
                {COPY.dock.fewer(fewer)}
              </button>
            ) : null}
            <button type="button" class="button button--second" onClick={onAllowance}>
              {COPY.dock.change}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
