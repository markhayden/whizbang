// @vitest-environment happy-dom
// The components of the v1.0 board's sections 2–5 and 7 (plan mU, task B1c-2), each in its
// states, read back as text and attributes; and the follow-ups of B1c-1's review: the top
// bar's ⋯ menu and Search's key, and a panel the keyboard shuts. Four groups carry every
// assertion of an old group of the old tree's ui/src/components: "badges for
// each result and mark" (status · Tag), "the status bar's backends" (status · StatusBar),
// "the answer bar and what the judge found" (status · VerdictCard) and "the run row"
// (pictures · HistoryRow).
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { useState } from "preact/hooks";
import { Columns } from "../shell/Columns";
import { startOf, type Panel, type Side } from "../shell/panels";
import { click, expectShownAsText, HOSTILE, render } from "../test/render";
import { source } from "../test/files";
import { AnswerBar } from "./AnswerBar";
import { ApproveDialog } from "./ApproveDialog";
import { AttemptsPanel } from "./AttemptsPanel";
import { Badge, badgeWords, resultBadge, type RunResult } from "./Badge";
import { BundleRow } from "./BundleRow";
import { DropZone } from "./DropZone";
import { ExampleCard } from "./ExampleCard";
import { ExportMenu } from "./ExportMenu";
import { findingMark, Findings, findingTone } from "./Findings";
import { ListPanel } from "./ListPanel";
import { PicturesWent } from "./PicturesWent";
import { QuitAccounting } from "./QuitAccounting";
import { receives, Recipients } from "./Recipients";
import { ReplayResult } from "./ReplayResult";
import { fits, less, RunDockCost } from "./RunDockCost";
import { RunRow } from "./RunRow";
import { StatusBar } from "./StatusBar";
import { onMac, TopBar } from "./TopBar";

const css = source("components/components.css");

describe("badges for each result and mark", () => {
  it("says each run's result in the badge words, a running one how far, and the marks", () => {
    const results: Record<RunResult, string> = {
      pass: "HELD",
      fail: "FAILED",
      unsure: "NOT SURE",
      not_checked: "NOT CHECKED",
      done: "DONE",
      cancelled: "CANCELLED",
      interrupted: "CANCELLED",
      error: "ERROR",
    };
    for (const [result, words] of Object.entries(results)) expect(badgeWords(resultBadge(result as RunResult)), result).toBe(words);
    expect(badgeWords("running", 0.4)).toBe("RUNNING · 40%");
    expect(badgeWords("running")).toBe("RUNNING");
    expect(badgeWords(resultBadge("pass"), undefined, "2 tries")).toBe("HELD · 2 TRIES");
    expect(badgeWords("draft")).toBe("DRAFT");
    expect(badgeWords("no-key")).toBe("NO KEY");
    expect(badgeWords("not-approved")).toBe("NOT APPROVED");
  });
  it("is filled while running and a wash behind its words as a verdict; free local work says free and that it stayed here", () => {
    const view = render(<Badge kind="running" />);
    expect(view.get("span").className).toBe("badge badge--running");
    view.rerender(<Badge kind="not-sure" />);
    expect(view.get("span").className).toBe("badge badge--not-sure");
    expect(css).toMatch(/\.badge--running \{ background: var\(--color-brass\); color: var\(--color-brass-ink\); \}/);
    expect(css).toMatch(/\.badge--not-sure \{ background: var\(--color-unsure-wash\); color: var\(--color-unsure\); \}/);
    view.rerender(<RunRow task="Find things" tone="copper" asked="bicycle" outcome="done" cost={0} when="now" href="#/runs/1" />);
    expect(view.get(".run-row__cost").textContent).toBe("free");
    view.rerender(<PicturesWent places={[{ tools: "find", what: "SAM 3" }]} />);
    expect(view.text()).toContain("Stayed on this Mac · find");
  });
});

describe("the status bar's backends", () => {
  it("says ready, the store, each backend, why one is not ready, and the version", () => {
    const view = render(<StatusBar reach="ready" store="/data/whizbang" version="0.1.0" backends={[{ name: "SAM3", ready: true }, { name: "HAIKU", ready: false, why: "no key" }]} />);
    expect(view.text()).toBe("● ready · store /data/whizbang · SAM3 ● · HAIKU ● no keywhizbang 0.1.0");
    expect(view.all(".status-bar__dot--ready")).toHaveLength(2);
    expect(view.get(".status-bar__why").textContent).toBe(" no key");
  });
  it("says a backend is not ready in words when the host gives no reason, so the dot is never the only sign", () => {
    const view = render(<StatusBar reach="ready" backends={[{ name: "SAM3", ready: true }, { name: "HAIKU", ready: false }]} />);
    expect(view.text()).toBe("● ready · SAM3 ● · HAIKU ● not ready");
    expect(view.all(".status-bar__why").map((why) => why.textContent)).toEqual([" not ready"]);
  });
  it("says the host can't be reached instead, and the host's words as text", () => {
    const view = render(<StatusBar reach="ready" store={HOSTILE} backends={[{ name: "x", ready: false, why: HOSTILE }]} />);
    expectShownAsText(view);
    view.rerender(<StatusBar reach="offline" />);
    expect(view.get("[role=status]").textContent).toBe("● not reachable");
  });
});

describe("the answer bar and what the judge found", () => {
  it("shows held, failed and not sure with their words first and the judge's reasons as text", () => {
    for (const verdict of ["held", "failed", "not-sure"] as const) {
      const view = render(
        <div>
          <AnswerBar outcome={verdict} facts="21.4 s · $0.04" said="Removed the bicycle." />
          <Findings
            findings={[
              { verdict, sure: "sure", said: "The bicycle is no longer visible.", quote: HOSTILE },
              { verdict, sure: "fairly", said: "the hose end is gone" },
            ]}
          />
        </div>,
      );
      expect(view.get("section").className).toBe(`answer answer--${verdict}`);
      expect(view.text().startsWith(badgeWords(verdict))).toBe(true);
      expect(view.all("li")).toHaveLength(2);
      expectShownAsText(view);
      view.unmount();
    }
  });
  it("marks each finding by its verdict and how sure, and only held and sure in the pass colour", () => {
    expect(findingMark({ verdict: "held", sure: "sure" })).toBe("HELD · SURE");
    expect(findingMark({ verdict: "held", sure: "fairly" })).toBe("HELD · FAIRLY");
    expect([findingTone({ verdict: "held", sure: "sure" }), findingTone({ verdict: "held", sure: "fairly" }), findingTone({ verdict: "failed", sure: "sure" })]).toEqual(["pass", "unsure", "lacquer"]);
    const view = render(<AnswerBar outcome="not-checked" facts="68 s" said="Not checked." actions={<button type="button">Check this attempt</button>} />);
    expect(view.get(".answer__actions").textContent).toBe("Check this attempt");
  });
});

describe("the run row", () => {
  it("shows a run, at rest and selected, what was asked as text, and opens it", () => {
    const onCopy = vi.fn();
    const view = render(<RunRow task="Remove and check" tone="copper" asked={HOSTILE} outcome={resultBadge("pass")} said="2 tries" ms={21400} cost={0.088} when="just now" href="#/runs/r1" onCopy={onCopy} />);
    expectShownAsText(view);
    expect(view.get(".run-row__outcome").textContent).toBe("HELD2 tries");
    expect(view.text()).toContain("$0.088");
    expect(view.text()).toContain("21.4 s");
    expect(view.get(".badge").className).toBe("badge badge--held");
    expect(view.get("a").getAttribute("href")).toBe("#/runs/r1");
    expect(view.get(".run-row__tone").className).toContain("tone--copper");
    click(view.get(".run-row__button"));
    expect(onCopy).toHaveBeenCalled();
    expect(view.get(".run-row").className).toBe("run-row");
    view.rerender(<RunRow task="Check an edit" tone="volt" asked="kitchen-wide.png" outcome="not-sure" cost={0.002} when="8m ago" href="#/runs/r2" selected />);
    expect(view.get(".run-row").className).toContain("run-row--selected");
    expect(view.get("a").getAttribute("aria-current")).toBe("true");
  });
});

describe("the list panels, examples and bundles", () => {
  it("lists a kit's tasks and the tool families, each a link, and the rest in one line", () => {
    const rows = [{ label: "Remove what you name", aside: "image + words → image", href: "#/rascal/remove" }];
    const view = render(<ListPanel title="Rascal" line="edit pictures" count="8 tasks" tone="copper" rows={rows} more={{ label: "+4 tasks ›", href: "#/rascal" }} />);
    expect(view.text()).toBe("Rascaledit pictures8 tasksRemove what you nameimage + words → image+4 tasks ›");
    expect(view.all("a").map((a) => a.getAttribute("href"))).toEqual(["#/rascal/remove", "#/rascal"]);
    expect(view.get(".list-panel__mark").className).toContain("tone--copper");
    view.rerender(<ListPanel title="Tools" line="single steps" count="35 tools" rows={rows} />);
    expect(view.all(".list-panel__mark")).toHaveLength(0);
  });
  it("opens an example, or asks before it replaces a draft that has not run", () => {
    const onOpen = vi.fn();
    const onReplace = vi.fn();
    const onOpenDraft = vi.fn();
    const view = render(<ExampleCard name="change_map · added" line="change_map · 2 pictures" onOpen={onOpen} />);
    click(view.get("button"));
    expect(onOpen).toHaveBeenCalled();
    view.rerender(<ExampleCard name="change_map · added" line="x" asking="change_map" onReplace={onReplace} onOpenDraft={onOpenDraft} />);
    expect(view.get(".example__question").textContent).toBe("You have an unrun change_map draft. Replace it with this example?");
    const [replace, mine] = view.all("button");
    click(replace!);
    click(mine!);
    expect([onReplace.mock.calls.length, onOpenDraft.mock.calls.length]).toEqual([1, 1]);
  });
  it("says what a bundle holds and replays it; takes a bundle dropped or chosen", () => {
    const onReplay = vi.fn();
    const view = render(<BundleRow name="seam.whizbang-bundle" line={HOSTILE} from="written here" when="just now" onReplay={onReplay} />);
    expectShownAsText(view);
    click(view.all("button")[0]!);
    expect(onReplay).toHaveBeenCalled();
    const onFiles = vi.fn();
    view.rerender(<DropZone onFiles={onFiles} />);
    const file = new File(["x"], "seam.whizbang-bundle");
    act(() => {
      const drop = new Event("drop", { bubbles: true, cancelable: true }) as Event & { dataTransfer: unknown };
      Object.defineProperty(drop, "dataTransfer", { value: { files: [file] } });
      view.get(".drop").dispatchEvent(drop);
    });
    expect(onFiles).toHaveBeenCalledWith([file]);
    expect(view.get(".drop__choose").textContent).toBe("Choose a file…");
  });
});

describe("where pictures go", () => {
  const google = { name: "Google", address: "https://generativelanguage.googleapis.com", classes: ["source_images", "prompts", "evidence"] as const, usedBy: "judge gemini", approved: false };
  it("lists each recipient with what it may receive, approved with Revoke or asking with Approve…, and anywhere else not approved", () => {
    const onApprove = vi.fn();
    const onRevoke = vi.fn();
    const fal = { name: "fal", address: "https://fal.run", classes: ["source_images", "derived_images"] as const, usedBy: "fill", approved: true };
    const view = render(<Recipients recipients={[{ ...fal, classes: [...fal.classes] }, { ...google, classes: [...google.classes] }]} onApprove={onApprove} onRevoke={onRevoke} />);
    const rows = view.all("tbody tr").map((row) => Array.from(row.children).map((cell) => cell.textContent));
    expect(rows).toEqual([
      ["fal", "https://fal.run", "your pictures · pictures whizbang made", "fill", "APPROVEDRevoke"],
      ["Google", "https://generativelanguage.googleapis.com", "would receive your pictures · your words · the judge's evidence", "judge gemini", "Approve…"],
      ["Anywhere else", "—", "nothing is sent", "—", "NOT APPROVED"],
    ]);
    click(view.get("[aria-label='Revoke fal']"));
    click(view.get("[aria-label='Approve… Google']"));
    expect([onRevoke.mock.calls[0], onApprove.mock.calls[0]]).toEqual([["fal"], ["Google"]]);
    expect(receives(["evidence"])).toBe("the judge's evidence");
  });
  it("asks to approve with the address, its use, each class to tick, and where it is saved", () => {
    const onToggle = vi.fn();
    const onApprove = vi.fn();
    const view = render(
      <ApproveDialog
        recipient="Google"
        said={HOSTILE}
        address={google.address}
        usedBy="checks"
        facts={[{ label: "Account", value: "…7f3a" }]}
        classes={[
          { name: "source_images", on: true },
          { name: "evidence", on: false },
        ]}
        note="A check needs all four."
        file="session.toml"
        onToggle={onToggle}
        onApprove={onApprove}
      />,
    );
    expectShownAsText(view);
    const dialog = view.get("[role=dialog]");
    expect(view.get(`#${dialog.getAttribute("aria-labelledby")}`).textContent).toBe("Send pictures to Google?");
    expect(view.all(".approve__fact").map((fact) => fact.textContent)).toEqual([`Address${google.address}`, "Used bychecks", "Account…7f3a"]);
    const boxes = view.all<HTMLInputElement>("input[type=checkbox]");
    expect(boxes.map((box) => box.checked)).toEqual([true, false]);
    expect(view.all("label").map((label) => label.textContent)).toEqual(["Your pictures · the ones you give a task", "The judge's evidence · the views and measures it asks for"]);
    act(() => {
      boxes[1]!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onToggle).toHaveBeenCalledWith("evidence");
    expect(view.get(".approve__file").textContent).toBe("saved to session.toml");
    click(view.all(".approve__buttons button")[1]!);
    expect(onApprove).toHaveBeenCalled();
  });
});

describe("the run dock's cost", () => {
  it("says the most a run can cost, what it sends and what is left after, with the price on Run", () => {
    const onRun = vi.fn();
    const view = render(<RunDockCost atMost={0.04} what="1 fill" sends="picture + mask to fal" left={99.63} allowance={100} onRun={onRun} />);
    expect(view.all(".dock-cost__line").map((line) => line.textContent)).toEqual(["At most$0.04 · 1 fill", "Sendspicture + mask to fal", "Left after$99.59 of $100"]);
    expect(view.get(".dock-cost__place").textContent).toBe("RUN DOCK · FITS");
    click(view.get(".dock-cost__run"));
    expect(onRun).toHaveBeenCalled();
    expect(view.get(".dock-cost__run").textContent).toBe("Run · up to $0.04");
  });
  it("offers no Run when the worst case is over what's left, says by how much and the two ways out", () => {
    const view = render(<RunDockCost atMost={0.46} what="3 fills, 48 judge calls" left={0.42} allowance={100} last={0.043} fewer={1} />);
    expect(view.all(".dock-cost__run")).toHaveLength(0);
    expect(view.get(".dock-cost__short").textContent).toBe("$0.42 · short by $0.04");
    expect(view.get(".dock-cost__usually").textContent).toBe("It usually costs far less (the last one was $0.043), but a run is only started when its worst case fits.");
    expect(view.all(".dock-cost__ways button").map((button) => button.textContent)).toEqual(["Make it 1 attempt", "Change the allowance"]);
    expect([fits(0.1, 0.1), fits(0.1 + 0.2, 0.3), fits(0.300001, 0.3)]).toEqual([true, true, false]);
  });
  it("leaves $0.00 after a worst case equal to what's left, counted in millionths", () => {
    const view = render(<RunDockCost atMost={0.1 + 0.2} what="1 fill" left={0.3} allowance={100} />);
    expect(view.all(".dock-cost__line").map((line) => line.textContent)).toEqual(["At most$0.30 · 1 fill", "Left after$0.00 of $100"]);
    expect([less(0.3, 0.1 + 0.2), less(0.46, 0.42)]).toEqual([0, 0.04]);
  });
});

describe("the report's, replay's and Quit's parts", () => {
  it("says where pictures went, each recipient approved, and offers the three exports", () => {
    const onPick = vi.fn();
    const view = render(<PicturesWent places={[{ tools: "find, shape", what: "SAM 3" }, { recipient: "fal", tools: "fill", what: "the picture and the mask" }]} />);
    expect(view.all("li").map((li) => li.textContent)).toEqual(["Stayed on this Mac · find, shapeSAM 3", "fal · fillthe picture and the mask · approved recipient"]);
    view.rerender(<ExportMenu onPick={onPick} />);
    const items = view.all("[role=menuitem]");
    expect(items.map((item) => item.querySelector(".export__title")?.textContent)).toEqual(["This page, as one file", "The run, as a bundle", "Export run"]);
    click(items[1]!);
    expect(onPick).toHaveBeenCalledWith("bundle");
    click(items[2]!);
    expect(onPick).toHaveBeenLastCalledWith("archive");
  });
  it("counts the attempts run of those asked, and says a replay's outcome", () => {
    const view = render(<AttemptsPanel ran={1} asked={3} lines={[{ title: "Attempt 1 · kept", said: HOSTILE, tone: "unsure" }]} />);
    expectShownAsText(view);
    expect(view.get(".attempts__count").textContent).toBe("1 of 3");
    expect(view.get(".attempts__said").className).toContain("attempts__said--unsure");
    view.rerender(<ReplayResult kind="reproduced" facts="offline · 2.5 s · $0.00" said="All 8 steps matched." />);
    expect(view.get("[role=status]").textContent).toBe("Reproducedoffline · 2.5 s · $0.00All 8 steps matched.");
    view.rerender(<ReplayResult kind="refused" said="Nothing ran." />);
    expect(view.get("[role=alert]").textContent).toBe("Can't replay offlinesaid before it startsNothing ran.");
  });
  it("says what quitting leaves: the run cancelled, what is charged, what is held for calls not answered, drafts kept", () => {
    const view = render(<QuitAccounting charged={0.002} calls="2 judge calls" outstanding={0.007} />);
    expect(view.all(".quit__row").map((row) => row.textContent)).toEqual([
      "The runends as cancelled, kept in History",
      "Charged$0.002 · 2 judge calls",
      "Asked, no answer yetup to $0.007 · held; charged at its most if it never answers",
      "Drafts and resultskept; they're here when you start again",
    ]);
    view.rerender(<QuitAccounting charged={0} calls="no calls" outstanding={0} />);
    expect(view.text()).not.toContain("Asked, no answer yet");
  });
});

describe("the top bar's menu and Search's key", () => {
  const bar = (mac?: boolean) => <TopBar homeHref="#/" links={[]} meter={null} menu={[{ label: "Models", href: "#/models" }]} mac={mac} />;
  it("shuts ⋯ on Escape, giving the focus back to it, and on a press outside it, not inside", () => {
    const view = render(bar(true));
    const more = view.get<HTMLButtonElement>(".top-bar__more");
    click(more);
    act(() => {
      view.get("[role=menu]").dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(view.all("[role=menu]")).toHaveLength(1);
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(view.all("[role=menu]")).toHaveLength(0);
    expect(document.activeElement).toBe(more);
    click(more);
    act(() => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(view.all("[role=menu]")).toHaveLength(0);
    view.unmount();
  });
  it("shows ⌘K on a Mac and Ctrl+K elsewhere", () => {
    const view = render(bar(false));
    expect(view.get(".top-bar__key").textContent).toBe("Ctrl+K");
    expect(view.get(".top-bar__search").getAttribute("aria-keyshortcuts")).toBe("Control+K");
    view.rerender(bar(true));
    expect(view.get(".top-bar__key").textContent).toBe("⌘K");
    expect([onMac({ platform: "MacIntel", userAgent: "" }), onMac({ platform: "", userAgent: "Mozilla/5.0 (X11; Linux x86_64)" }), onMac(undefined)]).toEqual([true, false, false]);
  });
});

describe("a panel the keyboard shuts", () => {
  it("gives the focus to its rail's button", () => {
    function Page() {
      const [panels, setPanels] = useState<Record<Side, Panel>>({ left: { open: true, width: 300 }, right: startOf("right", 1440) });
      return <Columns left={{ title: "Form", content: <p>form</p>, rail: <span>Form</span> }} main={<p>main</p>} panels={panels} onPanels={(side, panel) => setPanels((now) => ({ ...now, [side]: panel }))} />;
    }
    const view = render(<Page />);
    const edge = view.get("[role=separator]");
    edge.focus();
    act(() => {
      edge.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });
    expect(view.all("[role=separator]")).toHaveLength(0);
    expect(document.activeElement).toBe(view.get(".columns__rail--left button"));
    view.unmount();
  });
});
