// @vitest-environment happy-dom
// The run dock (frame 01; D4.05; plan mU, task B2a): carried from
// ui/src/components/status.test.tsx, "PlanBlock", every assertion kept in the dock's words
// (each need's figures; the needs by capability, backend and model, a loop's attempts and
// the bound; a stale plan said to be busy; a need not ready neither local nor free, with
// why; attempts asked against allowed), and the cost review of a paid run before Run.
import { describe, expect, it, vi } from "vitest";
import { click, render } from "../../test/render";
import type { PlanNeed } from "./form";
import { needFigures, RunDock } from "./RunDock";

const NEEDS: PlanNeed[] = [
  { capability: "segment", backend: "sam3", requests: 17, each: 0, total: 0, local: true },
  { capability: "fill", backend: "fal", model: "bria-eraser", requests: 3, each: 0.04, total: 0.12 },
  { capability: "judge", backend: "gemini", requests: 1, each: 0.002, total: 0.002 },
];

describe("the run dock's plan", () => {
  it("says each need's figures", () => {
    expect(needFigures(NEEDS[0]!)).toBe("17 req · free");
    expect(needFigures(NEEDS[1]!)).toBe("3 × ≤ $0.04");
    expect(needFigures(NEEDS[2]!)).toBe("1 × $0.002");
  });

  it("lists the needs by capability, backend and model, a loop's attempts, and the bound", () => {
    const view = render(<RunDock needs={NEEDS} bound={3.18} attempts={{ asked: 3, allowed: 3 }} why="Checking…" />);
    expect(view.all(".run-dock__name").map((el) => el.textContent)).toEqual(["segment · sam3", "fill · fal bria-eraser", "judge · gemini", "Attempts", "Up to"]);
    expect(view.get(".run-dock__total").textContent).toBe("$3.18");
    expect(view.text()).toContain("Attempts3");
    view.rerender(<RunDock needs={[NEEDS[0]!]} bound={0} stale why="Checking…" />);
    expect(view.get(".run-dock__total").textContent).toBe("free");
    expect(view.get("section").getAttribute("aria-busy")).toBe("true");
    expect(view.get<HTMLButtonElement>(".run-dock__run").disabled).toBe(true);
    expect(view.get(".run-dock__said").textContent).toBe("Checking…");
    // Another call's plan, none being made: faded, and not said to be busy.
    view.rerender(<RunDock needs={[NEEDS[0]!]} bound={0} unmatched why="At least 64." />);
    expect(view.get("section").getAttribute("aria-busy")).toBeNull();
    expect(view.get("section").getAttribute("data-unmatched")).toBe("true");
  });

  it("calls a need whose backend is not ready neither local nor free, says why, and holds nothing", () => {
    const unready: PlanNeed = { capability: "fill", backend: "default", requests: 1, each: 0, total: 0, local: false, ready: false, why: "the filler needs FAL_KEY in your env file" };
    expect(needFigures(unready)).toBe("not ready");
    const view = render(<RunDock needs={[NEEDS[0]!, unready]} bound={0} attempts={{ asked: 3, allowed: 1 }} ready={false} why="The filler needs FAL_KEY in your env file." />);
    expect(view.text()).not.toContain("1 req · free");
    expect(view.get(".run-dock__why").textContent).toBe("the filler needs FAL_KEY in your env file");
    expect(view.get(".run-dock__total").textContent).toBe("not ready");
    expect(view.text()).toContain("3 asked");
    expect(view.text()).not.toContain("of at most");
    // Ready, a loop whose allowance lets fewer attempts run than were asked says so.
    view.rerender(<RunDock needs={[NEEDS[1]!]} bound={0.04} attempts={{ asked: 3, allowed: 1 }} ready why={null} />);
    expect(view.text()).toContain("1 of the 3 asked");
  });

  it("reviews a paid run's bound against what is left before Run: Run says the price, or the ways out", () => {
    const run = vi.fn();
    const fewer = vi.fn();
    const view = render(<RunDock needs={[NEEDS[1]!]} bound={0.12} why={null} spend={{ left: 9.96, allowance: 10 }} onRun={run} onFewer={fewer} />);
    expect(view.get(".dock-cost").getAttribute("aria-label")).toBe("RUN DOCK · FITS");
    expect(view.text()).toContain("$0.12 · 3 fills");
    expect(view.text()).toContain("$9.84 of $10");
    click(view.get(".dock-cost__run"));
    expect(run).toHaveBeenCalledOnce();
    view.rerender(<RunDock needs={[NEEDS[1]!]} bound={0.12} attempts={{ asked: 3, allowed: 1 }} why={null} spend={{ left: 0.05, allowance: 10 }} onRun={run} onFewer={fewer} />);
    expect(view.get(".dock-cost").getAttribute("aria-label")).toBe("RUN DOCK · OVER WHAT'S LEFT");
    expect(view.text()).toContain("short by $0.07");
    expect(view.all(".dock-cost__run")).toHaveLength(0);
    click(view.all(".dock-cost__ways .button")[0]!);
    expect(fewer).toHaveBeenCalledOnce();
    // Free, or not ready: the plain Run, no review.
    view.rerender(<RunDock needs={[NEEDS[0]!]} bound={0} why={null} spend={{ left: 0, allowance: 10 }} />);
    expect(view.all(".dock-cost")).toHaveLength(0);
    expect(view.get<HTMLButtonElement>(".run-dock__run").disabled).toBe(false);
  });

  it("says no bound before any plan, says a reason said above only once, and shows the run key of the machine", () => {
    const view = render(<RunDock needs={[]} bound={null} why="Give Picture." mac={false} />);
    expect(view.get(".run-dock__total").textContent).toBe("—");
    expect(view.get(".run-dock__key").textContent).toBe("Ctrl+↵");
    const unready: PlanNeed = { capability: "fill", backend: "remote-fill", requests: 1, each: 0, total: 0, ready: false, why: "not approved" };
    view.rerender(<RunDock needs={[unready]} bound={0} ready={false} why="Not ready: fill. See above." whySaidAbove mac />);
    expect(view.all(".run-dock__why")).toHaveLength(0);
    expect(view.get(".run-dock__figures").textContent).toBe("not ready");
    expect(view.get(".run-dock__key").textContent).toBe("⌘↵");
  });
});
