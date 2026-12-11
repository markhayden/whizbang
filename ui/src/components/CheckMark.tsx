// The status set (the v0.3 board, A): one shape per outcome of a check, so it reads without
// colour: ✓ held, ◐ not sure, ✕ failed. Used on check rows, step chains and History; "not
// sure" is half a disc, never "?", which read as help (owner, 2026-12-05).
import { COPY } from "../copy/glossary";

export type Check = "held" | "not-sure" | "failed";

export const CHECKS: readonly Check[] = ["held", "not-sure", "failed"];

/** The shape alone, named for a reader that does not see it. */
export function CheckGlyph({ check }: { check: Check }) {
  return (
    <svg class={`check-glyph check-glyph--${check}`} width="18" height="18" viewBox="0 0 18 18" role="img" aria-label={COPY.checks[check]}>
      {check === "not-sure" ? (
        <>
          <circle cx="9" cy="9" r="7.5" class="check-glyph__ring" />
          <path d="M9 1.5 A7.5 7.5 0 0 1 9 16.5 Z" class="check-glyph__half" />
        </>
      ) : (
        <>
          <circle cx="9" cy="9" r="9" class="check-glyph__disc" />
          <path d={check === "held" ? "M6 9 L8 11 L12 7" : "M7 7 L11 11 M11 7 L7 11"} class="check-glyph__mark" />
        </>
      )}
    </svg>
  );
}

/** The shape and its word. */
export function CheckMark({ check }: { check: Check }) {
  return (
    <span class="check-mark">
      <CheckGlyph check={check} />
      <span class="check-mark__word" aria-hidden="true">
        {COPY.checks[check]}
      </span>
    </span>
  );
}
