// @vitest-environment happy-dom
// The run page (plan mU, task B3; frames 02, 03, 03b, 04, 05a; D2.4, D4.03, D4.04). Carried
// from ui/src/screens/run.test.tsx, "a run" (its steps as they start, its spend, Stop, its
// end read from its record, Run again; a check tagged by its verdict), and from
// ui/src/components/status.test.tsx, "StepList" and the run's half of "ProgressBar,
// SpendMeter, AllowanceBar, CostTable" (a bar of how far and one that only says it is going,
// spent of what is held, the cost split by capability and backend with free work as free),
// every assertion kept in the run page's words; then the lost connection, a fill stopped
// before it sends, and the drafts Run again, Use it and Continue write.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { ApiError, type Client } from "../../api/client";
import { draftOf, DRAFTS_KEY, localStore, saveDraft } from "../../api/drafts";
import { afterChange, type RunRecordView } from "../../api/resume";
import type { Hello, Polled, Prepared } from "../../api/types";
import { click, expectShownAsText, HOSTILE, render } from "../../test/render";
import { withJob } from "../task/inputs/pick";
import { Progress, RunPage, StepList } from "./Run";

const HELLO: Hello = {
  version: "0.1.0",
  kits: [
    {
      id: "rascal",
      name: "Rascal",
      tasks: [
        { name: "remove_prompt", title: "Remove what you name", kind: "recipe", tools: ["segment", "fill"], fields: [{ name: "image", kind: "picture", label: "Picture" }, { name: "prompt", kind: "text", label: "What to remove" }] },
        { name: "protect", title: "Protect a first edit", kind: "recipe", tools: ["invert"], fields: [{ name: "image", kind: "picture", required: true }, { name: "mask", kind: "artifact", required: true }] },
      ],
    },
  ],
};

const IMAGE = `sha256:${"a".repeat(64)}`;
const RESULT = `sha256:${"b".repeat(64)}`;
const MASK = `sha256:${"c".repeat(64)}`;

/** A run's record as the host answers it, ended as `outcome` with this verdict. */
function recorded(run: string, outcome: string, verdict: string | null, more: Partial<RunRecordView> = {}): RunRecordView {
  return {
    run,
    action: "remove_prompt",
    title: "Remove what you name",
    outcome,
    start_ms: 1000,
    end_ms: 4000,
    arguments: [{ name: "prompt", value: "the hose" }],
    inputs: [{ port: "image", type: "image", id: IMAGE }],
    outputs: [],
    verdict: verdict ? { word: verdict, why: "", reasons: [] } : null,
    cost: { lines: [], total: 0 },
    send_to: [],
    again: { task: "remove_prompt", kit: "rascal", title: "Remove what you name", values: { image: IMAGE, prompt: "the hose" }, from: [], kept: { set: "grow.px=4" } },
    ...more,
  };
}

function following(record: RunRecordView, prepared?: Prepared, recordOf: () => Promise<RunRecordView> = () => Promise.resolve(record)) {
  let answer: (polled: Polled) => void = () => undefined;
  let failed: (error: ApiError) => void = () => undefined;
  const made = {
    request: vi.fn((_: string, path: string) => (path.endsWith("/record") ? recordOf() : Promise.reject(new ApiError(404, "no")))),
    prepare: vi.fn(() => Promise.resolve(prepared ?? { ready: true })),
    pollRun: vi.fn((_: string, on: (polled: Polled) => void, error: (error: ApiError) => void) => {
      answer = on;
      failed = error;
      return () => undefined;
    }),
    cancelRun: vi.fn(() => Promise.resolve({ run: record.run, state: "stopping" })),
    blobUrl: vi.fn(() => new Promise(() => undefined)),
  } as unknown as Client;
  return {
    made,
    say: async (polled: Polled) => {
      act(() => answer(polled));
      await act(async () => undefined);
      await act(async () => undefined);
    },
    fail: (error: ApiError) => act(() => failed(error)),
  };
}

const key = (init: KeyboardEventInit, target: EventTarget = window) => act(() => void target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })));

const ended = (run: string, outcome: string, verdict: "pass" | "fail" | "unsure" | null = null): Polled => ({ run, state: "ended", outcome, verdict, events: [], next: 0, skipped: 0 });

describe("a run", () => {
  it("shows its steps as they start, its spend, and stops when asked", async () => {
    const { made, say } = following(recorded("r-1", "cancelled", null));
    const view = render(<RunPage id="r-1" hello={HELLO} client={made} now={() => Date.now()} />);
    await say({
      run: "r-1",
      state: "running",
      events: [{ seq: 0, at_ms: Date.now(), message: HOSTILE, event: { kind: "step_started", step: "segment", action: "segment" } }],
      next: 1,
      skipped: 0,
      action: "remove_prompt",
      arguments: { prompt: HOSTILE, image: IMAGE },
      spent: 0.01,
      reserved: 0.04,
    });
    expect(view.get("h1").textContent).toBe("Remove what you name");
    expect(view.get(".run-head .badge").textContent).toBe("RUNNING · STEP 1 OF 2");
    expect(view.all("[data-state]").map((step) => `${step.querySelector(".run-steps__name")?.textContent}:${step.getAttribute("data-state")}`)).toEqual(["segment:running", "fill:waiting"]);
    expect(view.get(".run-side").textContent).toContain("$0.01");
    expect(view.get("[role=meter]").getAttribute("aria-valuenow")).toBe("25");
    expect(view.get("[role=meter]").getAttribute("aria-label")).toBe("Spent of what is held");
    expect(view.get(".run-dock__said").textContent).toBe("Stopping now still charges the $0.01 already sent.");
    expectShownAsText(view);
    click(view.get(".run-dock__stop"));
    expect(made.cancelRun).toHaveBeenCalledWith("r-1");
    expect(view.text()).toContain("Stopping…");
    await say(ended("r-1", "cancelled"));
    // The answer comes from the run's record.
    expect(made.request).toHaveBeenCalledWith("GET", "/api/runs/r-1/record");
    expect(view.get(".answer .badge").textContent).toBe("CANCELLED");
    expect(view.all(".run-dock__stop")).toHaveLength(0);
    expect(view.text()).toContain("Run again");
    view.unmount();
  });

  it("tags a check that ended by its verdict", async () => {
    const { made, say } = following(recorded("r-2", "completed", "fail"));
    const view = render(<RunPage id="r-2" hello={HELLO} client={made} />);
    await say(ended("r-2", "completed", "fail"));
    expect(view.get(".answer .badge").textContent).toBe("FAILED");
    expect(view.text()).toContain("The check failed");
    view.unmount();
  });

  it("says a run whose id the store does not hold, and the lost connection until the host answers again", async () => {
    const lost = following(recorded("r-3", "completed", null));
    const view = render(<RunPage id="r-3" hello={HELLO} client={lost.made} />);
    lost.fail(new ApiError(0, "not answering"));
    expect(view.get(".offline").textContent).toContain("Runs already started keep going.");
    await lost.say({ run: "r-3", state: "running", events: [], next: 0, skipped: 0, action: "remove_prompt" });
    expect(view.all(".offline")).toHaveLength(0);
    view.unmount();
    const none = following(recorded("r-4", "completed", null));
    const gone = render(<RunPage id="r-4" hello={HELLO} client={none.made} />);
    none.fail(new ApiError(404, "no such run"));
    expect(gone.text()).toContain("No run has that id in this store.");
    gone.unmount();
  });
});

describe("asked again", () => {
  it("goes on from the last event after Try now, and lists each step once", async () => {
    const { made, say, fail } = following(recorded("r-20", "completed", null));
    const view = render(<RunPage id="r-20" hello={HELLO} client={made} />);
    const started = { seq: 0, at_ms: 0, message: "", event: { kind: "step_started" as const, step: "segment", action: "segment" } };
    await say({ run: "r-20", state: "running", events: [started], next: 1, skipped: 0, action: "remove_prompt" });
    fail(new ApiError(0, "not answering"));
    click(view.get(".offline button"));
    const asked = (made.pollRun as unknown as { mock: { calls: unknown[][] } }).mock.calls;
    expect(asked.at(-1)?.[3]).toBe(1);
    // An answer that brings the first event again adds it once.
    await say({ run: "r-20", state: "running", events: [started, { seq: 1, at_ms: 5, message: "", event: { kind: "step_ended", step: "segment", outcome: "completed", run: "c-1" } }], next: 2, skipped: 0 });
    expect(view.all("[data-state]").map((step) => `${step.querySelector(".run-steps__name")?.textContent}:${step.getAttribute("data-state")}`)).toEqual(["segment:done", "fill:waiting"]);
    expect(view.get(".run-head .badge").textContent).toBe("RUNNING · STEP 2 OF 2");
    view.unmount();
  });

  it("says a record it could not read, and reads it again on Try now", async () => {
    let tries = 0;
    const record = recorded("r-21", "completed", null);
    const { made, say } = following(record, undefined, () => (tries++ === 0 ? Promise.reject(new ApiError(0, "The playground's host is not answering.")) : Promise.resolve(record)));
    const view = render(<RunPage id="r-21" hello={HELLO} client={made} />);
    await say(ended("r-21", "completed"));
    expect(view.get(".callout__said").textContent).toBe("The run has ended, and what it made couldn't be read: The playground's host is not answering.");
    click(view.get(".callout__action button"));
    await act(async () => undefined);
    await act(async () => undefined);
    expect(view.get(".answer .badge").textContent).toBe("DONE");
    view.unmount();
  });
});

describe("the keys", () => {
  it("stops the run on Esc, but not from a field or while a menu takes it", async () => {
    const { made, say } = following(recorded("r-22", "cancelled", null));
    const view = render(<RunPage id="r-22" hello={HELLO} client={made} />);
    await say({ run: "r-22", state: "running", events: [], next: 0, skipped: 0, action: "remove_prompt" });
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    document.body.appendChild(menu);
    key({ key: "Escape" });
    menu.remove();
    const field = document.createElement("input");
    document.body.appendChild(field);
    key({ key: "Escape" }, field);
    field.remove();
    expect(made.cancelRun).not.toHaveBeenCalled();
    key({ key: "Escape" });
    expect(made.cancelRun).toHaveBeenCalledWith("r-22");
    view.unmount();
  });

  it("runs again on ⌘↵ once the run has ended, but not while Use it's search is typed in", async () => {
    localStorage.removeItem(DRAFTS_KEY);
    const go = vi.fn();
    const record = recorded("r-23", "completed", null, { outputs: [{ port: "image", type: "image", id: RESULT }], send_to: [{ task: "protect", kit: "rascal", title: "Protect a first edit", values: { image: RESULT }, from: ["image"] }] });
    const { made, say } = following(record);
    const view = render(<RunPage id="r-23" hello={HELLO} client={made} go={go} />);
    await say(ended("r-23", "completed"));
    click(useIt(view));
    key({ key: "Enter", metaKey: true }, view.get(".use-it__find"));
    expect(go).not.toHaveBeenCalled();
    click(useIt(view));
    key({ key: "Enter", metaKey: true });
    expect(go).toHaveBeenCalledWith("#/k/rascal/remove_prompt");
    view.unmount();
  });
});

/** The answer's Use it ▾, beside its main button (Save picture, task B4a). */
const useIt = (view: { all: <T extends Element>(selector: string) => T[] }) => view.all<HTMLButtonElement>(".answer button").find((one) => one.textContent?.startsWith("Use it"))!;

describe("how a run ended", () => {
  it("says what was done, what it cost by capability and backend, free work as free, and offers Use it", async () => {
    const record = recorded("r-5", "completed", null, {
      outputs: [
        { port: "image", type: "image", id: RESULT },
        { port: "mask", type: "mask", id: MASK },
      ],
      cost: { lines: [{ capability: "segment", backend: "local-seg", model: "m", requests: 1, cost: 0, free: true }, { capability: "fill", backend: HOSTILE, model: "fill", requests: 2, cost: 0.04, free: false }], total: 0.04 },
      send_to: [{ task: "protect", kit: "rascal", title: "Protect a first edit", values: { image: RESULT, mask: MASK }, from: ["image", "mask"], line: "the result as its image and mask" }],
    });
    const { made, say } = following(record);
    const view = render(<RunPage id="r-5" hello={HELLO} client={made} />);
    await say(ended("r-5", "completed"));
    expect(view.get(".answer .badge").textContent).toBe("DONE");
    expect(view.get(".answer__said").textContent).toBe("Done. It made a picture and a mask.");
    expect(view.all(".run-side__line dd").map((dd) => dd.textContent)).toEqual(["a picture and a mask", "free", "$0.04", "$0.04", "3.0 s"]);
    expect(view.all(".run-side__line dt").map((dt) => dt.textContent)).toEqual(["Made", "segment · local-seg", `fill × 2 · ${HOSTILE}`, "Total", "Took"]);
    expectShownAsText(view);
    // The viewer opens on Swipe, the picture made over the one given (frame 05a, O1-45).
    expect(view.get(".views__view[aria-pressed=true]").textContent).toBe("Swipe ▾");
    click(useIt(view));
    const row = view.get<HTMLAnchorElement>(".use-it__row");
    expect(row.getAttribute("href")).toBe("#/k/rascal/protect");
    expect(row.textContent).toContain("ready");
    view.unmount();
  });

  it("says plainly that a prompt matched nothing, with Run again", async () => {
    const { made, say } = following(recorded("r-6", "invalid", null, { invalid: "the step segment (segment) found nothing" }));
    const view = render(<RunPage id="r-6" hello={HELLO} client={made} />);
    await say(ended("r-6", "invalid"));
    expect(view.get(".callout .badge").textContent).toBe("ERROR");
    expect(view.get(".callout__said").textContent).toBe('Nothing in the picture matched "the hose". Name what to remove more exactly.');
    expect(view.get(".callout__facts").textContent).toContain("nothing found");
    expect(view.get(".callout__action").textContent).toBe("Run again");
    view.unmount();
  });

  it("stops before a fill that would send where the config does not allow, and says so with Approve", async () => {
    const draft = { task: "remove_prompt", kit: "rascal", title: "Remove what you name", values: { image: IMAGE, prompt: "the hose", filler: "remote-fill" }, from: [], kept: { from: "fill", from_feather_mask: MASK }, continues: { run: "r-7", step: "feather" }, case: "stopped" as const, kept_steps: ["segment", "feather"], runs: ["fill"], again: [], before: ["image", "prompt"], dropped: ["from", "from_feather_mask"] };
    const why = "https://remote-fill.example.org isn't approved to receive your pictures";
    const prepared: Prepared = { ready: false, missing: [{ capability: "fill", kind: "not_approved", why }], needs: [{ capability: "fill", backend: "remote-fill", requests: 1, each: 0.04, bound: 0.04 }] };
    const { made, say } = following(recorded("r-7", "completed", null, { outputs: [{ port: "until_feather_mask", type: "mask", id: MASK }], continue: draft }), prepared);
    const view = render(<RunPage id="r-7" hello={HELLO} client={made} />);
    await say(ended("r-7", "completed"));
    expect(made.prepare).toHaveBeenCalledWith("remove_prompt", { image: IMAGE, prompt: "the hose", filler: "remote-fill", from: "fill", from_feather_mask: MASK });
    expect(view.get(".callout .badge").textContent).toBe("STOPPED BEFORE SENDING");
    expect(view.get(".callout__said").textContent).toBe(`${why}. Nothing was sent.`);
    expect(view.get(".callout__action a").getAttribute("href")).toBe("#/models?approve=fill.remote-fill");
    expect(view.get(".step-failed").textContent).toContain("fill didn't run");
    view.unmount();
  });
});

describe("the drafts a result opens", () => {
  it("writes Run again with the run's inputs and Use it as the task form's sent draft, and Continue with where it starts", async () => {
    localStorage.removeItem(DRAFTS_KEY);
    const go = vi.fn();
    const draft = { task: "remove_prompt", kit: "rascal", title: "Remove what you name", values: { image: IMAGE, prompt: "the hose" }, from: [], kept: { from: "fill" }, continues: { run: "r-8", step: "feather" }, case: "stopped" as const, kept_steps: ["segment"], runs: ["fill"], again: [], before: ["image"], dropped: ["from"] };
    const record = recorded("r-8", "completed", null, {
      outputs: [{ port: "image", type: "image", id: RESULT }],
      continue: draft,
      send_to: [{ task: "protect", kit: "rascal", title: "Protect a first edit", values: { image: RESULT }, from: ["image"], job_of: "r-8" }],
    });
    const { made, say } = following(record);
    const view = render(<RunPage id="r-8" hello={HELLO} client={made} go={go} now={() => 9000} />);
    await say(ended("r-8", "completed"));
    const kept = () => JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "[]") as Array<Record<string, unknown>>;
    click(view.get(".run-dock .button"));
    expect(go).toHaveBeenLastCalledWith("#/k/rascal/remove_prompt");
    expect(kept()[0]).toEqual({ kit: "rascal", task: "remove_prompt", values: { image: IMAGE, prompt: "the hose" }, pictures: { [IMAGE]: { id: IMAGE, name: "r-8 · its picture" } }, at: 9000, kept: { set: "grow.px=4" } });
    // Continue's draft runs something else than the unrun Run again just kept: it asks first.
    click(view.get(".answer .button--main"));
    click(view.get(".run-replacing .button--main"));
    expect(kept()[0]?.continued).toEqual({ continues: { run: "r-8", step: "feather" }, case: "stopped", kept_steps: ["segment"], runs: ["fill"], again: [], before: ["image"], dropped: ["from"] });
    expect(kept()[0]?.kept).toEqual({ from: "fill" });
    click(view.get(".answer .button--second"));
    click(view.get(".use-it__row"));
    const sent = kept().find((one) => one.task === "protect");
    expect(sent?.sent).toEqual({ run: "r-8", kit: "rascal", title: "Remove what you name", at: 4000, fields: ["image"], jobOf: "r-8" });
    expect(sent?.pictures).toEqual({ [RESULT]: { id: RESULT, name: "r-8 · result" } });
    view.unmount();
  });
});

describe("an unrun draft of the same task", () => {
  it("is replaced only on a yes, and a draft that would run the same is not asked about", async () => {
    localStorage.removeItem(DRAFTS_KEY);
    saveDraft(localStore(), { kit: "rascal", task: "remove_prompt", values: { image: IMAGE, prompt: "my own words" }, pictures: {}, at: 1 });
    const go = vi.fn();
    const { made, say } = following(recorded("r-24", "completed", null));
    const view = render(<RunPage id="r-24" hello={HELLO} client={made} go={go} now={() => 5} />);
    await say(ended("r-24", "completed"));
    click(view.get(".run-dock .button"));
    expect(go).not.toHaveBeenCalled();
    expect(view.get(".run-replacing").textContent).toContain("This replaces the draft of Remove what you name you have not run yet.");
    expect(draftOf(localStore(), "remove_prompt")?.values.prompt).toBe("my own words");
    click(view.get(".run-replacing .button--main"));
    expect(go).toHaveBeenCalledWith("#/k/rascal/remove_prompt");
    expect(draftOf(localStore(), "remove_prompt")?.values.prompt).toBe("the hose");
    expect(view.all(".run-replacing")).toHaveLength(0);
    // The same draft again: opened at once.
    click(view.get(".run-dock .button"));
    expect(go).toHaveBeenCalledTimes(2);
    view.unmount();
  });
});

describe("a continue draft changed on the form", () => {
  it("lets go of where it starts when a field a step before it takes changes, and keeps it for any other", () => {
    const carried = { continued: { continues: { run: "r-9", step: "feather" }, case: "stopped", kept_steps: ["segment"], runs: ["fill"], again: [], before: ["image", "prompt"], dropped: ["from", "from_feather_mask"] }, kept: { from: "fill", from_feather_mask: MASK, set: "grow.px=4" } };
    expect(afterChange(carried, "filler")).toBe(carried);
    expect(afterChange(carried, "prompt")).toEqual({ kept: { set: "grow.px=4" } });
    expect(afterChange({ kept: { from: "fill" } }, "prompt")).toEqual({ kept: { from: "fill" } });
  });
});

describe("the step list and the bars", () => {
  it("renders done, failed, running and waiting steps, an attempt divider and a gap", () => {
    const view = render(
      <StepList
        entries={[
          { kind: "step", key: "1", name: "find", state: "done", ms: 4100, where: "local" },
          { kind: "step", key: "2", name: "judge", state: "failed", ms: 3000, note: HOSTILE },
          { kind: "attempt", key: "a2", number: 2, change: "widen the mask" },
          { kind: "skipped", key: "s", count: 12 },
          { kind: "step", key: "3", name: "fill", state: "running", ms: 6200 },
          { kind: "step", key: "4", name: "judge", state: "waiting" },
        ]}
      />,
    );
    expectShownAsText(view);
    expect(view.all("[data-state]").map((el) => el.getAttribute("data-state"))).toEqual(["done", "failed", "running", "waiting"]);
    expect(view.all(".run-steps__glyph").map((el) => el.textContent)).toEqual(["✓", "✕", "◐", "○"]);
    expect(view.get("[role=separator]").textContent).toBe("ATTEMPT 2 · widen the mask");
    expect(view.get(".run-steps__skipped").textContent).toBe("12 messages not kept");
    expect(view.all(".run-steps__figures").map((el) => el.textContent)).toEqual(["done · 4.1 s · local", "failed · 3.0 s", "running · 6.2 s", "next"]);
    expect(view.all("[role=progressbar]")).toHaveLength(1);
    view.unmount();
  });

  it("renders a bar of how far, and one that only says it is going", () => {
    const view = render(<Progress share={0.78} label="How far the run is" />);
    expect(view.get("[role=progressbar]").getAttribute("aria-valuenow")).toBe("78");
    view.rerender(<Progress share={null} label="fill running" />);
    expect(view.get("[role=progressbar]").className).toContain("run-bar--going");
    expect(view.get("[role=progressbar]").getAttribute("aria-valuenow")).toBeNull();
    view.unmount();
  });
});

describe("pick what to keep", () => {
  it("shows on a segment result and opens select with every mask found, asking before it replaces an unrun draft of select", async () => {
    localStorage.removeItem(DRAFTS_KEY);
    const second = `sha256:${"d".repeat(64)}`;
    const hello: Hello = { ...HELLO, tools: [{ name: "select", title: "select", kind: "primitive", fields: [{ name: "mask", kind: "artifact", required: true }] }] };
    const record = recorded("r-30", "completed", null, {
      action: "segment",
      title: "segment",
      arguments: [{ name: "query", value: "the cup" }],
      outputs: [
        { port: "mask", type: "mask", id: MASK, on: IMAGE, share: 0.1 },
        { port: "mask", type: "mask", id: second, on: IMAGE, share: 0.05 },
      ],
      send_to: [],
    });
    saveDraft(localStore(), { kit: "", task: "select", values: { mask: [MASK] }, pictures: {}, at: 1 });
    const go = vi.fn();
    const { made, say } = following(record);
    const view = render(<RunPage id="r-30" hello={hello} client={made} go={go} now={() => 5} />);
    await say(ended("r-30", "completed"));
    const pick = view.all<HTMLButtonElement>(".answer button").find((one) => one.textContent === "Pick what to keep")!;
    expect(pick.classList.contains("button--main")).toBe(true);
    click(pick);
    // The unrun draft of select is not replaced without a yes.
    expect(go).not.toHaveBeenCalled();
    expect(draftOf(localStore(), "select")?.values.mask).toEqual([MASK]);
    click(view.get(".run-replacing .button--main"));
    expect(go).toHaveBeenCalledWith("#/k/tools/select");
    const draft = draftOf(localStore(), "select")!;
    expect(draft.values.mask).toEqual([MASK, second]);
    expect((draft.sent as { fields?: string[] } | undefined)?.fields).toEqual(["mask"]);
    // Without select in this build, there is no button.
    view.unmount();
    const bare = following(record);
    const without = render(<RunPage id="r-30" hello={HELLO} client={bare.made} go={go} />);
    await bare.say(ended("r-30", "completed"));
    expect(without.get(".answer__said").textContent).toBe('Found 2 things for "the cup". Each is its own mask, best first.');
    expect(without.all(".answer button").map((one) => one.textContent)).not.toContain("Pick what to keep");
    without.unmount();
  });
});

// Task B4b's results on the run page (frames 06, D1.6, D2.3), carried from the old result
// screen's "the result screen" (ui/src/screens/result/result.test.tsx): not checked said once,
// the verdict with how it got there, a run that made no picture opened on its evidence with
// its key and measurements, an evidence picture that cannot be had said so, and every picture
// and mask a run made, each labelled; every text a run gave shown as text.
describe("task B4b's results", () => {
  const EDIT = `sha256:${"e".repeat(64)}`;
  const OTHER = `sha256:${"f".repeat(64)}`;

  it("says once, plainly, why a loop was not checked, that its judge was not used, and its attempts", async () => {
    const why = "no judge is ready: the judge needs GEMINI_KEY in your env file";
    const record = recorded("r-40", "completed", null, {
      action: "remove_checked",
      title: "Remove and check",
      arguments: [{ name: "prompt", value: "the hose" }, { name: "attempts", value: 3 }, { name: "judge", value: "gemini-4-argon" }],
      outputs: [{ port: "image", type: "image", id: RESULT }],
      attempts: { list: [{ attempt: 1, verdict: null, unchecked: why, changed: null, painted_share: 0.039, cost: 0.04, picture: RESULT }], kept: 1, ended: `one unchecked pass: ${why}`, reason: "check_could_not_run" },
    } as Partial<RunRecordView>);
    const { made, say } = following(record);
    const view = render(<RunPage id="r-40" hello={HELLO} client={made} />);
    await say(ended("r-40", "completed"));
    expect(view.get(".answer .badge").textContent).toBe("NOT CHECKED");
    expect(view.text().split("needs GEMINI_KEY in your env file")).toHaveLength(2);
    expect(view.text()).not.toContain("key_env");
    expect(view.text()).toContain("gemini-4-argon · not used");
    expect(view.all(".attempts__title").map((one) => one.textContent)).toEqual(["Attempt 1 · kept", "Attempts 2 and 3"]);
    expect(view.get(".attempts__count").textContent).toBe("1 of 3");
    view.unmount();
  });

  it("shows a check's verdict, what it checked and how sure, its places on the picture, and every text of the run as text", async () => {
    const record = recorded("r-41", "completed", "unsure", {
      action: "source-fidelity",
      title: "Check an edit",
      arguments: [{ name: "brief", value: HOSTILE }],
      inputs: [
        { port: "candidate", type: "image", id: EDIT },
        { port: "source", type: "image", id: IMAGE },
      ],
      verdict: { word: "unsure", why: HOSTILE, reasons: [`RQ1: held (confident): ${HOSTILE}`, `SF2: cant_tell (tentative): ${HOSTILE}`], places: [{ image: EDIT, box: [0.25, 0.25, 0.75, 0.75] }] },
    } as Partial<RunRecordView>);
    const { made, say } = following(record);
    made.blobUrl = vi.fn((path: string) => Promise.resolve(`blob:${path}`)) as Client["blobUrl"];
    const view = render(<RunPage id="r-41" hello={HELLO} client={made} />);
    await say(ended("r-41", "completed", "unsure"));
    expect(view.get(".answer .badge").textContent).toBe("NOT SURE");
    expect(view.get(".answer__said").textContent).toBe(`The check couldn't confirm everything: ${HOSTILE}`);
    expect(view.all(".findings__mark").map((one) => one.textContent)).toEqual(["HELD · SURE", "NOT SURE · FAIRLY"]);
    expect(view.get(".findings .board-caption").textContent).toBe("WHAT WAS CHECKED · 2");
    expect(view.all(".views__view").map((one) => one.textContent)).toEqual(["Checked", "Original"]);
    expect(view.get(".views__view[aria-pressed=true]").textContent).toBe("Checked");
    expectShownAsText(view);
    view.unmount();
  });

  it("opens a run that made no picture on its evidence, with its key and its measurements by name, and says when the evidence cannot be had", async () => {
    const KEY = "White: an edge in both images. Magenta: an edge only in frame.";
    const record = recorded("r-42", "completed", null, {
      action: "edge_similarity",
      title: "edge_similarity",
      arguments: [],
      inputs: [
        { port: "frame", type: "image", id: IMAGE },
        { port: "against", type: "image", id: EDIT },
      ],
      diagnostics: [{ name: "edge_similarity-evidence.png", kind: "image", bytes: 900 }],
      measurements: [
        { name: "edge_similarity", value: 0.97512345, unit: "ratio" },
        { name: HOSTILE, value: 0.0238, unit: HOSTILE },
      ],
      evidence: { name: "edge_similarity-evidence.png", key: KEY },
    } as Partial<RunRecordView>);
    const { made, say } = following(record);
    made.blobUrl = vi.fn((path: string) => (path.includes("/diagnostics/") ? Promise.reject(new Error("the host was too busy")) : new Promise(() => undefined))) as Client["blobUrl"];
    const view = render(<RunPage id="r-42" hello={HELLO} client={made} />);
    await say(ended("r-42", "completed"));
    await act(async () => undefined);
    expect(view.get(".answer .badge").textContent).toBe("MEASURED");
    expect(view.get(".answer__said").textContent).toBe("The edges match: 0.98 of 1.");
    expect(view.get(".views__view[aria-pressed=true]").textContent).toBe("Evidence");
    expect(made.blobUrl).toHaveBeenCalledWith("/api/runs/r-42/diagnostics/edge_similarity-evidence.png", expect.anything());
    expect(view.get(".viewer__legend").textContent).toBe(KEY);
    expect(view.get(".viewer__stage [role=alert]").textContent).toBe("This picture couldn't be shown: the host was too busy");
    const facts = view.all(".run-side__line").map((one) => `${one.querySelector("dt")?.textContent}=${one.querySelector("dd")?.textContent}`);
    expect(facts.slice(0, 3)).toEqual(["edge similarity=0.98", `${HOSTILE.replace(/_/g, " ")}=0.024 ${HOSTILE}`, "Blind spot=Pictures not in one grid score low whatever changed: line them up first."]);
    expectShownAsText(view);
    view.unmount();
  });

  it("shows every picture and every mask a run made, each labelled, and opens any of them", async () => {
    const record = recorded("r-43", "completed", null, {
      action: "details",
      title: "details",
      arguments: [],
      inputs: [{ port: "image", type: "image", id: IMAGE }],
      outputs: [
        { port: "images", type: "image", id: RESULT },
        { port: "images", type: "image", id: EDIT },
        { port: "map", type: "image", id: MASK },
        { port: "mask", type: "mask", id: RESULT, on: IMAGE },
        { port: "mask", type: "mask", id: OTHER, on: null },
      ],
    });
    const { made, say } = following(record);
    const view = render(<RunPage id="r-43" hello={HELLO} client={made} />);
    await say(ended("r-43", "completed"));
    expect(view.all(".views__view").map((one) => one.textContent)).toEqual(["Picture 1", "Picture 2", "Map", "Mask 1", "Mask 2", "Picture"]);
    expect(view.get(".views__view[aria-pressed=true]").textContent).toBe("Picture 1");
    click(view.all(".views__view").find((one) => one.textContent === "Mask 2")!);
    expect(made.blobUrl).toHaveBeenCalledWith(`/api/artifacts/${OTHER}/overlay`, expect.anything());
    click(view.all(".views__view").find((one) => one.textContent === "Mask 1")!);
    expect(made.blobUrl).toHaveBeenCalledWith(`/api/artifacts/${RESULT}/overlay?on=${IMAGE}`, expect.anything());
    expect(view.get(".viewer__legend").textContent).toBe("The mask over its picture: what it changes is tinted");
    view.unmount();
  });

  it("sends a check the run's job and no brief beside it", () => {
    expect(withJob({ candidate: RESULT, brief: "x" }, "r-1")).toEqual({ candidate: RESULT, job_of: "r-1" });
    expect(withJob({ candidate: RESULT, brief: "x" }, null)).toEqual({ candidate: RESULT, brief: "x" });
  });
});
