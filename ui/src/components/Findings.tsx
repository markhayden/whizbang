// What the judge found (C1.0, 7; frames D3.4 and D2.4): one line a question the judge
// answered, its verdict and how sure, then the finding in plain words and the judge's own
// words, quoted. Held and sure is the pass colour; anything less sure is the not-sure colour,
// and a failed finding the danger colour. The judge's words are shown as text, never as
// markup.
import { BADGES, COPY } from "../copy/glossary";

export type Verdict = "held" | "not-sure" | "failed";

export interface Finding {
  verdict: Verdict;
  sure: "sure" | "fairly";
  said: string;
  /** The judge's own words, if it gave any. */
  quote?: string;
}

const WORD: Record<Verdict, (typeof BADGES)[number]> = { held: "HELD", "not-sure": "NOT SURE", failed: "FAILED" };

/** "HELD · SURE". */
export function findingMark(finding: Pick<Finding, "verdict" | "sure">): string {
  return `${WORD[finding.verdict]} · ${COPY.sure[finding.sure]}`;
}

/** The colour of a finding: only held and sure is the pass colour. */
export function findingTone(finding: Pick<Finding, "verdict" | "sure">): "pass" | "unsure" | "lacquer" {
  if (finding.verdict === "failed") return "lacquer";
  return finding.verdict === "held" && finding.sure === "sure" ? "pass" : "unsure";
}

export function Findings({ findings, title = COPY.findings }: { findings: Finding[]; title?: string }) {
  return (
    <section class="findings" aria-label={title}>
      <h3 class="board-caption">{title}</h3>
      <ul class="findings__list">
        {findings.map((finding, index) => (
          <li class="findings__row" key={index}>
            <span class={`findings__mark findings__mark--${findingTone(finding)}`}>{findingMark(finding)}</span>
            <span class="findings__said">
              {finding.said}
              {finding.quote ? <span class="findings__quote"> “{finding.quote}”</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
