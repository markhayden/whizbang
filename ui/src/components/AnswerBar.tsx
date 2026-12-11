// The answer bar (C1.0, 2; frames D2.3 and D2.4): how a run came out, at the top of its
// result. Its badge, then its time, cost and when; one sentence that says what happened; the
// main button for that outcome, then the others. The stripe on its left is the badge's colour.
import type { ComponentChildren } from "preact";
import { Badge, type BadgeKind } from "./Badge";

export interface AnswerBarProps {
  outcome: BadgeKind;
  /** Said after the badge's word: "stopped at feather". */
  detail?: string;
  /** "68 s · $0.04 · just now". */
  facts: string;
  /** The one sentence, in plain words. */
  said: string;
  /** The main button first, then the others and ⋯. */
  actions?: ComponentChildren;
}

export function AnswerBar({ outcome, detail, facts, said, actions }: AnswerBarProps) {
  return (
    <section class={`answer answer--${outcome}`} aria-label={said}>
      <span class="answer__stripe" />
      <div class="answer__body">
        <div class="answer__head">
          <Badge kind={outcome} detail={detail} />
          <span class="answer__facts">{facts}</span>
        </div>
        <p class="answer__said">{said}</p>
      </div>
      {actions ? <div class="answer__actions">{actions}</div> : null}
    </section>
  );
}
