// @vitest-environment happy-dom
// The replay of one run (plan mU, task B9a; frame D3.8; D4.05): the report's words for each
// outcome, every word of it put in as text; Replay… offline at once, or live with its cost
// reviewed; and a live replay whose cost is refused never starts. Carried from
// ui/src/bundles.test.tsx, "a replay's report" and "the replay dialog".
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import type { Client } from "../../api/client";
import type { Prepared } from "../../api/types";
import { click, expectShownAsText, HOSTILE, render } from "../../test/render";
import { reportTitle, type ReplayReport } from "../bundles/bundling";
import { ReplayDialog } from "./ReplayDialog";
import { ReportView } from "./ReplayReport";

const settle = async () => {
  await act(async () => undefined);
  await act(async () => undefined);
};

const REPORT: ReplayReport = { replay: "r-2", of: "r-1", bundle: null, mode: "offline", report: "reproduced", differences: [], more: 0, stopped: null, settings: [], spent_micros: 0 };

const AGAIN = { task: "source-fidelity", values: { source: "s", candidate: "c", brief: "the brief" }, kept: { set: "x" }, job_of: "r-1" };

const PLAN: Prepared = { ready: true, handle: "h-1", bound: 0.04, needs: [{ capability: "judge", backend: "cloud-judge", model: "judge", requests: 1, each: 0.04, bound: 0.04 }] };

function client(plan: Prepared, left: number | null | "pending" | "failed") {
  return {
    prepare: vi.fn(() => Promise.resolve(plan)),
    request: vi.fn((method: string, path: string) => {
      if (path === "/api/spend" && left === "pending") return new Promise(() => undefined);
      if (path === "/api/spend" && left === "failed") return Promise.reject(new Error("no"));
      if (path === "/api/spend") return Promise.resolve({ allowance: left === null ? null : 10, left: left ?? 0 });
      if (method === "POST") return Promise.resolve({ run: "r-new" });
      return Promise.reject(new Error(path));
    }),
  } as unknown as Client & { prepare: ReturnType<typeof vi.fn>; request: ReturnType<typeof vi.fn> };
}

afterEach(() => vi.restoreAllMocks());

describe("a replay", () => {
  it("says how it came out in the frame's words", () => {
    expect(reportTitle(REPORT)).toBe("Reproduced");
    expect(reportTitle({ ...REPORT, report: "differs", differences: [{ place: "1", what: "fill", original: "a", replay: "b" }], more: 1 })).toBe("Differs in 2 places");
    expect(reportTitle({ ...REPORT, report: "differs", differences: [{ place: "1", what: "fill", original: "a", replay: "b" }], more: 0 })).toBe("Differs in 1 place");
    expect(reportTitle({ ...REPORT, report: "diverged", stopped: { kind: "diverged", capability: "judge", request: 2, why: "w" } })).toBe("Diverged at judge request 2");
    expect(reportTitle({ ...REPORT, report: "unanswerable", stopped: { kind: "unanswerable", capability: "judge", request: 1, why: "w" } })).toBe("Can't replay offline");
    const view = render(<ReportView report={{ ...REPORT, mode: "live", spent_micros: 40_000, report: "differs", differences: [{ place: "1 attempt 1", what: "check · verdict", original: "fail", replay: "pass" }], more: 0, settings: [{ place: "fill", what: "model", original: "eraser", replay: "bria-eraser" }] }} />);
    expect(view.get("[role=region]").getAttribute("aria-label")).toBe("Replay report");
    expect(view.get(".replay-report__title").textContent).toBe("Differs in 1 place");
    expect(view.get(".replay-report__facts").textContent).toBe("live · $0.04");
    expect(view.text()).toContain("1 attempt 1 · check · verdict · fail → pass");
    expect(view.text()).toContain("Setting changed since: fill model eraser → bria-eraser.");
    expect(view.get<HTMLAnchorElement>(".replay-report__compare").getAttribute("href")).toBe("#/compare/r-1/r-2");
    view.unmount();
  });

  it("puts every word of a report in as text", () => {
    const view = render(
      <ReportView report={{ ...REPORT, of: HOSTILE, report: "differs", differences: [{ place: HOSTILE, what: HOSTILE, original: HOSTILE, replay: "b" }], more: 0, settings: [{ place: HOSTILE, what: "m", original: "a", replay: "b" }] }} />,
    );
    expectShownAsText(view);
    view.unmount();
    const stopped = render(<ReportView report={{ ...REPORT, report: "unanswerable", stopped: { kind: "unanswerable", capability: "judge", request: 1, why: HOSTILE } }} />);
    expectShownAsText(stopped);
    stopped.unmount();
  });

  it("replays offline at once, and live only with its cost reviewed", async () => {
    const made = client(PLAN, 5);
    const started = vi.fn();
    const view = render(<ReplayDialog client={made} run="r-1" title="Check an edit" again={AGAIN} onStarted={started} onCancel={() => undefined} />);
    expect(view.get("[role=dialog]").getAttribute("aria-modal")).toBe("true");
    expect(view.get(".replay-dialog__title").textContent).toBe("Replay Check an edit");
    expect(view.get(".replay-dialog__foot .button--main").textContent).toBe("Replay offline");
    expect(made.prepare).not.toHaveBeenCalled();
    // Live: the call Run again makes is prepared, its job in place of its brief, and its needs shown.
    click(view.all<HTMLInputElement>("input[type=radio]")[1]!);
    await settle();
    expect(made.prepare).toHaveBeenCalledWith("source-fidelity", { set: "x", source: "s", candidate: "c", job_of: "r-1" });
    const review = view.get("[role=group]");
    expect(review.getAttribute("aria-label")).toBe("Live, with the cost reviewed");
    expect(review.textContent).toContain("judge · cloud-judge · judge · up to $0.04");
    const button = view.get<HTMLButtonElement>(".replay-dialog__foot .button--main");
    expect(button.textContent).toBe("Replay live · up to $0.04");
    click(button);
    await settle();
    expect(made.request).toHaveBeenCalledWith("POST", "/api/runs/r-1/replay", expect.objectContaining({ live: true, handle: "h-1" }));
    expect(started).toHaveBeenCalledWith("r-new");
    view.unmount();

    // Offline sends no handle and is not reviewed.
    const offline = client(PLAN, 5);
    const quiet = render(<ReplayDialog client={offline} run="r-1" title="Check an edit" again={AGAIN} onStarted={() => undefined} onCancel={() => undefined} />);
    click(quiet.get(".replay-dialog__foot .button--main"));
    await settle();
    const [, , body] = offline.request.mock.calls.find(([method]) => method === "POST")!;
    expect(body).toEqual({ live: false, request_id: expect.stringMatching(/^play-/) });
    expect(offline.prepare).not.toHaveBeenCalled();
    quiet.unmount();
  });

  it("never starts a live replay whose cost is refused", async () => {
    // Over what is left of the allowance.
    const over = client(PLAN, 0.01);
    const view = render(<ReplayDialog client={over} run="r-1" title="Check an edit" again={AGAIN} onStarted={() => undefined} onCancel={() => undefined} />);
    click(view.all<HTMLInputElement>("input[type=radio]")[1]!);
    await settle();
    const button = view.get<HTMLButtonElement>(".replay-dialog__foot .button--main");
    expect(button.disabled).toBe(true);
    expect(view.get("[role=alert]").textContent).toBe("A live replay could spend $0.04, more than the $0.01 left of the allowance, so it does not start.");
    act(() => void button.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await settle();
    expect(over.request.mock.calls.filter(([method]) => method === "POST")).toEqual([]);
    view.unmount();
    // Not ready under the config now, or not reviewed at all.
    for (const [plan, said] of [
      [{ ready: false, why: "the judge needs a key" }, "the judge needs a key"],
      [{ ready: true, handle: null, bound: 0 }, "This run's call is not ready under the config now, so a live replay cannot start."],
    ] as Array<[Prepared, string]>) {
      const refused = client(plan, 5);
      const shown = render(<ReplayDialog client={refused} run="r-1" title="t" again={AGAIN} onStarted={() => undefined} onCancel={() => undefined} />);
      click(shown.all<HTMLInputElement>("input[type=radio]")[1]!);
      await settle();
      expect(shown.get<HTMLButtonElement>(".replay-dialog__foot .button--main").disabled).toBe(true);
      expect(shown.get("[role=alert]").textContent).toBe(said);
      shown.unmount();
    }
    // A ready call with no bound, or an allowance not read yet or unreadable: never enabled.
    for (const [plan, left, said] of [
      [{ ready: true, handle: "h-1" }, 5, "This run's call has no bound on what it may spend, so a live replay cannot start."],
      [PLAN, "failed", "What is left of the allowance could not be read, so a live replay cannot start."],
      [PLAN, "pending", null],
    ] as Array<[Prepared, "pending" | "failed" | number, string | null]>) {
      const held = client(plan, left);
      const shown = render(<ReplayDialog client={held} run="r-1" title="t" again={AGAIN} onStarted={() => undefined} onCancel={() => undefined} />);
      click(shown.all<HTMLInputElement>("input[type=radio]")[1]!);
      await settle();
      const button = shown.get<HTMLButtonElement>(".replay-dialog__foot .button--main");
      expect(button.disabled).toBe(true);
      if (said) expect(shown.get("[role=alert]").textContent).toBe(said);
      else expect(shown.all("[role=alert]")).toHaveLength(0);
      act(() => void button.dispatchEvent(new MouseEvent("click", { bubbles: true })));
      await settle();
      expect(held.request.mock.calls.filter(([method]) => method === "POST")).toEqual([]);
      shown.unmount();
    }
    // No allowance set: nothing to be over.
    const free = client(PLAN, null);
    const open = render(<ReplayDialog client={free} run="r-1" title="t" again={AGAIN} onStarted={() => undefined} onCancel={() => undefined} />);
    click(open.all<HTMLInputElement>("input[type=radio]")[1]!);
    await settle();
    expect(open.get<HTMLButtonElement>(".replay-dialog__foot .button--main").disabled).toBe(false);
    open.unmount();
    const unreviewed = client(PLAN, 5);
    const none = render(<ReplayDialog client={unreviewed} run="r-1" title="t" again={null} onStarted={() => undefined} onCancel={() => undefined} />);
    click(none.all<HTMLInputElement>("input[type=radio]")[1]!);
    await settle();
    expect(none.get<HTMLButtonElement>(".replay-dialog__foot .button--main").disabled).toBe(true);
    expect(none.get("[role=alert]").textContent).toBe("The cost could not be reviewed, so a live replay cannot start.");
    none.unmount();
  });
});
