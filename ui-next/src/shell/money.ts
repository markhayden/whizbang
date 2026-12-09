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

/**
 * Millionths of a dollar as money, as the command line says one (`usd` of
 * crates/whizbang/src/spend.rs): the dollars and the cents, with the digits after them only
 * where they are not nothing: `$0.37`, `$0.007`, `$0.0996`, `$4.00`. An allowance of whole
 * dollars is said bare, as the top bar of every frame draws it: `of $100`.
 */
export function amount(usd: number, whole = false): string {
  if (!Number.isFinite(usd) || usd < 0) return "$—";
  const micros = Math.round(usd * 1_000_000);
  const dollars = Math.floor(micros / 1_000_000);
  if (whole && micros % 1_000_000 === 0) return `$${dollars}`;
  let part = String(micros % 1_000_000).padStart(6, "0");
  while (part.length > 2 && part.endsWith("0")) part = part.slice(0, -1);
  return `$${dollars}.${part}`;
}

/** A sum of the books as money; one that stopped at the largest number is said so, as the command line says it. */
export function sumOf(sum: Sum): string {
  return sum.stopped ? COPY.spend.uncounted : amount(sum.usd);
}

export function meterOf(answer: SpendAnswer): Meter {
  const exact = answer.counted.exactly;
  // When the books can only bound what is counted, its parts are bounds too, and say so.
  const bound = (sum: Sum) => (exact || sum.stopped ? sumOf(sum) : COPY.spend.atLeast(sumOf(sum)));
  const counted = bound(answer.counted.sum);
  const lines = [
    { label: COPY.spend.counted, amount: counted },
    { label: COPY.spend.charged, amount: bound(answer.charged) },
    { label: COPY.spend.held, amount: bound(answer.held) },
    { label: COPY.spend.unresolved, amount: bound(answer.unresolved), note: COPY.spend.unresolvedNote },
  ];
  if (answer.allowance === null || answer.epoch === 0) {
    return { counted, of: COPY.spend.none, share: 0, lines, label: `${counted} · ${COPY.spend.none}` };
  }
  const of = COPY.spend.of(amount(answer.allowance, true));
  const full = answer.counted.sum.stopped || answer.allowance <= 0;
  const share = full ? 1 : Math.min(1, Math.max(0, answer.counted.sum.usd / answer.allowance));
  return { counted, of, share, lines, label: `${counted} ${of}` };
}

