// The loop's answer (plan mU, task B4b; frames D2.3 and D2.4): NOT CHECKED when no attempt
// was checked, with why said once; "1 of 3 · enough" from the attempts asked and why they
// ended; each attempt with its verdict, what it changed and its share repainted; the
// attempts not run; and the attempts side by side.
import { describe, expect, it } from "vitest";
import type { RunRecordView } from "../../api/resume";
import { answerOf } from "../answers";
import { attemptLines, attemptsOf, endedWords, type AttemptsView } from "./attempts";

const id = (hex: string) => `sha256:${hex.repeat(64).slice(0, 64)}`;
const PICTURE = id("a");
const ONE = id("b");
const TWO = id("c");
const WHY = "no judge is ready: the judge's key was refused (401 or 403)";

function loop(attempts: AttemptsView, more: Partial<RunRecordView> = {}): RunRecordView {
  return {
    run: "r-3",
    action: "remove_checked",
    outcome: "completed",
    arguments: [
      { name: "prompt", value: "the bicycle" },
      { name: "attempts", value: 3 },
      { name: "judge", value: "cloud-judge" },
    ],
    inputs: [{ port: "image", type: "image", id: PICTURE }],
    outputs: [{ port: "image", type: "image", id: ONE }],
    attempts,
    ...more,
  } as RunRecordView;
}

describe("the loop's answer", () => {
  it("says NOT CHECKED with why once, which attempts didn't run, and that the judge was not used", () => {
    const unchecked = loop({ list: [{ attempt: 1, verdict: null, unchecked: WHY, changed: null, painted_share: 0.039, cost: 0.04, picture: ONE }], kept: 1, ended: `one unchecked pass: ${WHY}`, reason: "check_could_not_run" }, { verdict: null });
    const answer = answerOf(unchecked)!;
    expect(answer.badge).toBe("not-checked");
    expect(answer.said).toBe(`Removed the bicycle, but it isn't checked: ${WHY}, so attempts 2 and 3 didn't run.`);
    expect(answer.facts).toEqual([
      { label: "Changed", value: "3.9% of the picture" },
      { label: "Checked", value: "no", weak: true },
      { label: "Attempts", value: "1 of 3 · the rest not run" },
      { label: "Judge", value: "cloud-judge · not used", weak: true },
    ]);
    // Why is said once: in the sentence, never again in the facts or the attempts.
    const lines = attemptLines(unchecked, attemptsOf(unchecked)!);
    expect(lines).toEqual([
      { title: "Attempt 1 · kept", said: "not checked · repainted 3.9% · $0.04", tone: "muted" },
      { title: "Attempts 2 and 3", said: "not run: with no verdict, there's nothing to try again for", tone: "muted" },
    ]);
    const words = [answer.said, ...answer.facts.map((one) => one.value), ...lines.map((one) => `${one.title} ${one.said}`)].join("\n");
    expect(words.split("key was refused")).toHaveLength(2);
  });

  it("says a checked loop by its verdict, 1 of 3 · enough, and each attempt with its verdict and what it changed", () => {
    const checked = loop(
      {
        list: [
          { attempt: 1, verdict: "fail", unchecked: null, changed: null, painted_share: 0.02, cost: 0.042, picture: TWO },
          { attempt: 2, verdict: "unsure", unchecked: null, changed: "wider mask, 8 px", painted_share: 0.035, cost: 0.042, picture: ONE },
        ],
        kept: 2,
        ended: "nothing says the thing is still there",
        reason: "nothing_says_it_remains",
      },
      { verdict: { word: "unsure", why: "w", reasons: [] } },
    );
    const answer = answerOf(checked)!;
    expect(answer.badge).toBe("not-sure");
    expect(answer.said).toBe("Removed the bicycle, but the check couldn't confirm everything.");
    expect(answer.facts).toEqual([
      { label: "Changed", value: "3.5% of the picture" },
      { label: "Checked", value: "yes · not sure" },
      { label: "Attempts", value: "2 of 3 · enough" },
    ]);
    expect(attemptLines(checked, attemptsOf(checked)!)).toEqual([
      { title: "Attempt 1", said: "failed · repainted 2.0% · $0.042", tone: "lacquer" },
      { title: "Attempt 2 · kept", said: "not sure · wider mask, 8 px · repainted 3.5% · $0.042", tone: "unsure" },
      { title: "Attempt 3", said: "not run: nothing says it's still there, so another fill can't help", tone: "muted" },
    ]);
    // The kept picture over the one given, and the attempts side by side, the kept one marked.
    expect(answer.shows).toMatchObject({ before: PICTURE, after: ONE, kind: "picture" });
    expect(answer.views![0]).toEqual({ id: "attempts", label: "Attempts", kind: "attempts", pictures: [{ id: TWO, label: "Attempt 1", kept: false }, { id: ONE, label: "Attempt 2 · kept", kept: true }] });
    expect(endedWords({ list: [], kept: 0, ended: "its own words", reason: "a word not known" })).toBe("its own words");
  });

  it("is no loop's answer for a run with no attempts", () => {
    expect(answerOf({ run: "r", action: "remove", outcome: "completed", arguments: [], inputs: [], outputs: [] })).toBeNull();
  });
});
