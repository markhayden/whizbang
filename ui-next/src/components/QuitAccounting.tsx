// What quitting now would leave (C1.0, 7; frame D3b.3): the run going ends as cancelled and is
// kept; what it has been charged, and for which calls; what it asked and has no answer to,
// which stays held and is charged at its most if it never answers (spec section 5, "Money":
// charged and held, as the books hold them); and that drafts and results are kept.
import { COPY } from "../copy/glossary";
import { amount } from "../shell/money";

export interface QuitAccountingProps {
  /** Charged so far, US dollars, and for what: "2 judge calls". */
  charged: number;
  calls: string;
  /** What is asked with no answer yet, at its most; 0 when nothing is. */
  outstanding: number;
}

export function QuitAccounting({ charged, calls, outstanding }: QuitAccountingProps) {
  const row = (label: string, value: string, tone = "") => (
    <div class="quit__row">
      <dt>{label}</dt>
      <dd class={tone}>{value}</dd>
    </div>
  );
  return (
    <section class="quit" aria-label={COPY.quit.title}>
      <h3 class="board-caption">{COPY.quit.title}</h3>
      <dl class="quit__rows">
        {row(COPY.quit.run, COPY.quit.ends)}
        {row(COPY.quit.charged, `${amount(charged)} · ${calls}`, "quit__mono")}
        {outstanding > 0 ? row(COPY.quit.asked, COPY.quit.held(amount(outstanding)), "quit__mono quit__held") : null}
        {row(COPY.quit.drafts, COPY.quit.kept)}
      </dl>
    </section>
  );
}
