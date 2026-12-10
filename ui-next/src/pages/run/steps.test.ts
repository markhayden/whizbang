// A run's steps from its events (plan mU, task B3; frames 02, 03 and D2.4): carried from
// ui/src/form.test.ts, "the step list", every assertion kept: each step marked as it starts
// and ends with its time, the recipe's steps to come waiting while it goes and not once it
// has ended, a divider before each attempt after the first, a gap where events were not
// kept, and a failed step's outcome. Then what a step's end made, how far the run is, how
// it ended, and a step that found nothing.
import { describe, expect, it } from "vitest";
import type { JournalLine, RunEvent } from "../../api/types";
import { attemptOf, endBadge, failedStep, hear, nothingFound, progressOf, stepsOf, type StepEntry } from "./steps";

const line = (seq: number, at_ms: number, event: RunEvent): JournalLine => ({ seq, at_ms, message: "", event });
const said = (entries: StepEntry[]) => entries.map((e) => (e.kind === "step" ? `${e.name}:${e.state}` : e.kind === "attempt" ? `attempt ${e.number} ${e.change ?? ""}` : `skipped ${e.count}`));

describe("the step list", () => {
  it("marks each step as it starts and ends, and the recipe's steps still to come as waiting", () => {
    const heard = hear([], [line(0, 1000, { kind: "step_started", step: "segment", action: "segment" }), line(1, 1500, { kind: "step_ended", step: "segment", outcome: "completed", run: "r-1", outputs: [{ port: "mask", type: "mask", id: "sha256:aa" }] }), line(2, 1600, { kind: "step_started", step: "select", action: "select" })], 0, 0);
    const entries = stepsOf(heard, ["segment", "select", "fill"], 2000, true);
    expect(entries.map((e) => (e.kind === "step" ? [e.name, e.state, e.ms] : [e.kind]))).toEqual([
      ["segment", "done", 500],
      ["select", "running", 400],
      ["fill", "waiting", undefined],
    ]);
    // What a step made, as its end said it.
    expect(entries[0]?.kind === "step" && entries[0].outputs).toEqual([{ port: "mask", type: "mask", id: "sha256:aa" }]);
    expect(stepsOf(heard, ["segment", "select", "fill"], 2000, false).some((e) => e.kind === "step" && e.state === "waiting")).toBe(false);
    expect(progressOf(entries, false)).toEqual({ done: 1, total: 3, at: 2, share: 1 / 3 });
    expect(progressOf(entries, true).share).toBeNull();
  });

  it("puts a divider before each attempt after the first, a gap where events were not kept, and a failed step's outcome", () => {
    let heard = hear([], [line(0, 0, { kind: "attempt_started", number: 1 }), line(1, 0, { kind: "step_started", step: "remove", action: "remove_prompt", attempt: 1 }), line(2, 10, { kind: "step_ended", step: "remove", outcome: "completed", run: "r-2", attempt: 1 }), line(3, 10, { kind: "step_started", step: "check", action: "check", attempt: 1 }), line(4, 20, { kind: "step_ended", step: "check", outcome: "error", run: "r-3", attempt: 1 })], 0, 0);
    heard = hear(heard, [line(9, 30, { kind: "attempt_started", number: 2, changed: "widen the mask" }), line(10, 30, { kind: "step_started", step: "remove", action: "remove_prompt", attempt: 2 }), line(11, 31, { kind: "answered", capability: "fill", backend: "cloud-fill", model: "fill", ms: 12, ended: "ok" })], 4, 5);
    const entries = stepsOf(heard, [], 40, true);
    expect(said(entries)).toEqual(["remove:done", "check:failed", "skipped 4", "attempt 2 widen the mask", "remove:running", "check:waiting"]);
    const failed = entries[1];
    expect(failed?.kind === "step" && failed.note).toBe("error · run r-3");
    const running = entries[4];
    expect(running?.kind === "step" && running.where).toBe("cloud-fill · 12 ms");
    expect(attemptOf(heard)).toBe(2);
  });
});

describe("what is heard again", () => {
  it("drops lines at or below the last one heard, and a gap already heard", () => {
    const once = hear([], [line(0, 0, { kind: "step_started", step: "segment", action: "segment" })], 0, 0);
    // Asked again from the start: the line it has is not added twice; the new one is.
    const again = hear(once, [line(0, 0, { kind: "step_started", step: "segment", action: "segment" }), line(1, 5, { kind: "step_ended", step: "segment", outcome: "completed", run: "r-1" })], 0, 0);
    expect(again.map((item) => ("skipped" in item ? `gap ${item.seq}` : item.seq))).toEqual([0, 1]);
    expect(said(stepsOf(again, ["segment", "fill"], 10, true))).toEqual(["segment:done", "fill:waiting"]);
    const gapped = hear([], [line(5, 0, { kind: "step_started", step: "fill", action: "fill" })], 5, 0);
    expect(hear(gapped, [line(5, 0, { kind: "step_started", step: "fill", action: "fill" })], 5, 0)).toEqual(gapped);
  });
});

describe("how a run ended", () => {
  it("is its verdict in the glossary's words, else its outcome", () => {
    expect(endBadge("completed", "pass")).toBe("held");
    expect(endBadge("completed", "fail")).toBe("failed");
    expect(endBadge("completed", "unsure")).toBe("not-sure");
    expect(endBadge("completed", null)).toBe("done");
    expect(endBadge("cancelled", undefined)).toBe("cancelled");
    expect(endBadge("invalid", undefined)).toBe("error");
    expect(endBadge("error", undefined)).toBe("error");
  });

  it("says plainly that a step found nothing, with what was asked, and names the step a failure ended at", () => {
    const words = "the step segment (segment) found nothing";
    expect(nothingFound({ invalid: words, arguments: [{ name: "prompt", value: " the thing " }] })).toBe('Nothing in the picture matched "the thing". Name what to remove more exactly.');
    expect(nothingFound({ error: { message: words }, arguments: [] })).toBe("Nothing was found in the picture where the task looked. Point at it more exactly, or name it.");
    expect(nothingFound({ invalid: "something else", arguments: [] })).toBeNull();
    expect(failedStep("the step fill (fill) ended as an error of the type fill")).toBe("fill");
    expect(failedStep(null)).toBeNull();
  });
});
