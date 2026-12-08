// The top bar's spend meter, read from the store's books (`GET /api/spend`; plan mU, task B1c,
// item 1; spec section 5, "Money"; ADR 0016). It shows what is counted against the
// allowance, of the allowance; charged and held under it, which add up to what is counted
// (`spend::fold`); and unresolved beside them, an amount that overlaps them, never a third
// addend: the calls with no answer, outstanding or settled at their bound
// (`spend::reading`), so it can be larger than charged. A balance the engine can only bound
// (`counted.exactly` false) reads "at least".
import { COPY } from "../copy/glossary";

/** A sum of the books: US dollars, and whether a call was stopped in it. */
export interface Sum {
  usd: number;
  stopped?: boolean;
}

/** What `GET /api/spend` answers (crates/whizbang/src/play_models.rs, `spend`). */
export interface SpendAnswer {
  /** The newest reset's number; 0 when the store was never given an allowance. */
  epoch: number;
  allowance: number | null;
  counted: { exactly: boolean; sum: Sum };
  charged: Sum;
  held: Sum;
  unresolved: Sum;
  left: number;
}

export interface Meter {
  /** "$0.37", or "at least $0.37" when the books can only bound it; none without an allowance. */
  counted: string;
  /** "of $100", or "no allowance". */
  of: string;
  /** How much of the bar is filled, 0 to 1. */
  share: number;
  /** Under it and beside it, each with its words. */
  lines: Array<{ label: string; amount: string; note?: string }>;
  /** One sentence for a reader that does not see the bar. */
  label: string;
}

/** An amount as the meter says it: cents, or tenths of a cent when there are any; a whole allowance bare. */
export function amount(usd: number, whole = false): string {
  if (!Number.isFinite(usd)) return "$—";
  const micros = Math.round(usd * 1_000_000);
  if (whole && micros % 1_000_000 === 0) return `$${micros / 1_000_000}`;
  const value = micros / 1_000_000;
  return `$${Math.round(value * 100) * 10_000 === micros ? value.toFixed(2) : value.toFixed(3)}`;
}

export function meterOf(answer: SpendAnswer): Meter {
  const exact = answer.counted.exactly;
  const counted = exact ? amount(answer.counted.sum.usd) : COPY.spend.atLeast(amount(answer.counted.sum.usd));
  const lines = [
    { label: COPY.spend.counted, amount: counted },
    { label: COPY.spend.charged, amount: amount(answer.charged.usd) },
    { label: COPY.spend.held, amount: amount(answer.held.usd) },
    { label: COPY.spend.unresolved, amount: amount(answer.unresolved.usd), note: COPY.spend.unresolvedNote },
  ];
  if (answer.allowance === null || answer.epoch === 0) {
    return { counted, of: COPY.spend.none, share: 0, lines, label: `${counted} · ${COPY.spend.none}` };
  }
  const of = COPY.spend.of(amount(answer.allowance, true));
  const share = answer.allowance > 0 ? Math.min(1, Math.max(0, answer.counted.sum.usd / answer.allowance)) : 1;
  return { counted, of, share, lines, label: `${counted} ${of}` };
}
