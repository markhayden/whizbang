// A run's row (C1.0, 3; frames D3.1 and D3.3): its picture, its task in its kit's tone, what
// was asked, its badge and what it found, its time, cost and when. The row opens the run;
// hovered, focused or selected it shows Copy command and ⋯. A free run's cost says so.
import { COPY } from "../copy/glossary";
import { amount } from "../shell/money";
import { elapsed } from "../format";
import { Badge, type BadgeKind } from "./Badge";
import type { Tone } from "./kitTone";

export interface RunRowProps {
  /** The address of its picture's thumbnail, if it has one. */
  picture?: string;
  task: string;
  /** Its kit's tone; a tool's run, under no kit, has a grey ring. */
  tone?: Tone;
  /** What was asked: "bicycle · brick-house-original". */
  asked: string;
  outcome: BadgeKind;
  /** What it found, after the badge: "removed; sure it's gone · 1 of 3 attempts". */
  said?: string;
  ms?: number;
  /** US dollars it cost; 0 is free. */
  cost: number;
  when: string;
  href: string;
  selected?: boolean;
  onCopy?: () => void;
  onMore?: () => void;
}

export function RunRow({ picture, task, tone, asked, outcome, said, ms, cost, when, href, selected, onCopy, onMore }: RunRowProps) {
  return (
    <div class={`run-row${selected ? " run-row--selected" : ""}`}>
      <a class="run-row__open" href={href} aria-current={selected ? "true" : undefined}>
        {picture ? <img class="run-row__picture" src={picture} alt="" /> : <span class="run-row__picture" />}
        <span class="run-row__task">
          <span class={tone ? `run-row__tone tone--${tone}` : "run-row__tone run-row__tone--tool"} />
          {task}
        </span>
        <span class="run-row__asked">{asked}</span>
        <span class="run-row__outcome">
          <Badge kind={outcome} />
          {said ? <span class="run-row__said">{said}</span> : null}
        </span>
        <span class="run-row__time">{ms === undefined ? "" : elapsed(ms)}</span>
        <span class="run-row__cost">{cost > 0 ? amount(cost) : COPY.runRow.free}</span>
        <span class="run-row__gap" />
        <span class="run-row__when">{when}</span>
      </a>
      <span class="run-row__actions">
        <button type="button" class="run-row__button" onClick={onCopy}>
          {COPY.runRow.copyCommand}
        </button>
        <button type="button" class="run-row__button run-row__button--square" aria-label={COPY.more} onClick={onMore}>
          ⋯
        </button>
      </span>
    </div>
  );
}
