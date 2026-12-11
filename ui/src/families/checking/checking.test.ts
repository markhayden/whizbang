// Checking's answer (plan mU, task B4b; frames 06 and 06b): the verdict's own badge, a
// sentence that says the verdict first (O1-88), what was checked with how sure the judge was,
// its places on the picture checked, every picture in order, and a per-subject comparison
// marked EXPERIMENTAL.
import { describe, expect, it } from "vitest";
import type { RunRecordView } from "../../api/resume";
import { answerOf } from "../answers";
import { checkedOf, checkedOfRecord, placesOn, verdictSaid, type VerdictView } from "./answer";

const id = (hex: string) => `sha256:${hex.repeat(64).slice(0, 64)}`;
const SOURCE = id("a");
const EDIT = id("b");

function check(verdict: VerdictView, more: Partial<RunRecordView> = {}): RunRecordView {
  return {
    run: "r-9",
    action: "source-fidelity",
    outcome: "completed",
    arguments: [{ name: "judge", value: "cloud-judge" }],
    inputs: [
      { port: "candidate", type: "image", id: EDIT },
      { port: "source", type: "image", id: SOURCE },
    ],
    outputs: [],
    verdict,
    ...more,
  } as RunRecordView;
}

describe("checking's answer", () => {
  it("reads each reason as the question, the judge's answer and how sure, and shows a reason of another shape whole", () => {
    expect(checkedOf("RQ1: held (confident): The wall lantern is gone.")).toEqual({ id: "RQ1", verdict: "held", sure: "sure", said: "The wall lantern is gone." });
    expect(checkedOf("SF2: cant_tell (tentative): A second lantern may have changed.")).toEqual({ id: "SF2", verdict: "not-sure", sure: "fairly", said: "A second lantern may have changed." });
    expect(checkedOf("RQ3: violation (confident): The door moved.").verdict).toBe("failed");
    expect(checkedOf("chk:ob:SF1@candidate: violation (confident): The fixture's judge says so.")).toEqual({ id: "chk:ob:SF1@candidate", verdict: "failed", sure: "sure", said: "The fixture's judge says so." });
    expect(checkedOf("<b>not a reason line</b>")).toEqual({ id: null, verdict: "not-sure", sure: "fairly", said: "<b>not a reason line</b>" });
  });

  it("marks each answer as the engine's rows do: hidden, tentative violations and tentative helds are unsure", () => {
    expect(checkedOf("RQ2: hidden (confident): The lantern is behind the tree.")).toEqual({ id: "RQ2", verdict: "not-sure", sure: "sure", said: "The lantern is behind the tree." });
    expect(checkedOf("RQ3: violation (tentative): The door may have moved.")).toMatchObject({ verdict: "not-sure", sure: "fairly" });
    expect(checkedOf("RQ4: held (tentative): Probably kept.").verdict).toBe("not-sure");
    expect(checkedOf("RQ5: allowed_change (tentative): A shadow lighter.").verdict).toBe("not-sure");
    expect(checkedOf("RQ6: allowed_change (confident): A shadow lighter.").verdict).toBe("held");
    expect(checkedOf("RQ7: observed (confident): A bird.").verdict).toBe("held");
    // Under an unsure verdict, the sentence names what made it unsure, never a raw reason line.
    const unsure = { word: "unsure", why: "RQ3: violation (tentative): The door may have moved.", reasons: ["RQ1: held (confident): Gone.", "RQ3: violation (tentative): The door may have moved."] };
    expect(verdictSaid(unsure, unsure.reasons.map(checkedOf))).toBe("The check couldn't confirm everything: The door may have moved.");
    const hidden = { word: "unsure", why: "x", reasons: ["RQ2: hidden (confident): The lantern is behind the tree."] };
    expect(verdictSaid(hidden, hidden.reasons.map(checkedOf))).toBe("The check couldn't confirm everything: The lantern is behind the tree.");
  });

  it("says the verdict first, then the first thing not held, never backwards (O1-88)", () => {
    const held = { word: "pass", why: "", reasons: ["RQ1: held (confident): Gone.", "RQ2: held (confident): Blends in."] };
    expect(verdictSaid(held, held.reasons.map(checkedOf))).toBe("The check held: the judge found each of the 2 things it was asked as it should be.");
    const unsure = { word: "unsure", why: "summary", reasons: ["RQ1: held (confident): Gone.", "SF2: cant_tell (tentative): A second lantern may have changed."] };
    expect(verdictSaid(unsure, unsure.reasons.map(checkedOf))).toBe("The check couldn't confirm everything: A second lantern may have changed.");
    const failed = { word: "fail", why: "the why", reasons: ["RQ1: violation (confident): The hose is still there."] };
    expect(verdictSaid(failed, failed.reasons.map(checkedOf))).toBe("The check failed: The hose is still there.");
    expect(verdictSaid({ word: "fail", why: "the why", reasons: [] }, [])).toBe("The check failed: the why");
  });

  it("names a use case's pictures by their role in its job's order", () => {
    const images = answerOf(check({ word: "pass", why: "", reasons: [] }, { inputs: [{ port: "images", type: "image", id: EDIT }, { port: "images", type: "image", id: SOURCE }] }))!;
    expect(images.views!.map((one) => one.label)).toEqual(["Checked", "Original"]);
    const reality = answerOf(check({ word: "pass", why: "", reasons: [] }, { action: "reference-consistency", inputs: [{ port: "images", type: "image", id: EDIT }, { port: "images", type: "image", id: SOURCE }] }))!;
    expect(reality.views!.map((one) => one.label)).toEqual(["Checked", "Reference"]);
  });

  it("badges a check by its verdict, opens on the picture checked with its numbered places, and shows the other in order", () => {
    const verdict: VerdictView = {
      word: "unsure",
      why: "w",
      reasons: ["RQ1: held (confident): Gone.", "SF2: cant_tell (tentative): Not sure about the left."],
      places: [
        { image: EDIT, box: [0.25, 0.25, 0.75, 0.75] },
        { image: SOURCE, box: [0, 0, 1, 1] },
        { image: EDIT, polygon: [[0.1, 0.2], [0.3, 0.2], [0.3, 0.6]] },
      ],
    };
    const answer = answerOf(check(verdict))!;
    expect(answer.family).toBe("checking");
    expect(answer.badge).toBe("not-sure");
    expect(answer.views!.map((one) => [one.label, one.kind])).toEqual([
      ["Checked", "places"],
      ["Original", "picture"],
    ]);
    expect(answer.views![0]).toMatchObject({ picture: EDIT, places: [{ box: [0.25, 0.25, 0.75, 0.75] }, { box: [0.1, 0.2, 0.3, 0.6] }] });
    expect(placesOn(verdict, SOURCE)).toEqual([{ box: [0, 0, 1, 1] }]);
    expect(answer.facts).toEqual([{ label: "Judge", value: "cloud-judge" }]);
    expect(checkedOfRecord(check(verdict)).map((one) => one.verdict)).toEqual(["held", "not-sure"]);
    expect(answer.main).toEqual({ kind: "use-it", label: "Use it" });
  });

  it("marks a per-subject comparison EXPERIMENTAL, and says plainly when there is no verdict", () => {
    const subject = answerOf(check({ word: "pass", why: "", reasons: [] }, { measurements: [{ name: "one_minus_iou", value: 0.12, unit: "ratio" }] }))!;
    expect(subject.facts).toContainEqual({ label: "Per subject", value: "0.12 · EXPERIMENTAL" });
    const none = answerOf(check(null as unknown as VerdictView))!;
    expect(none.said).toBe("The check gave no verdict.");
    expect(none.badge).toBeUndefined();
  });
});
