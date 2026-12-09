// @vitest-environment happy-dom
// Send to and a sent draft's first line (plan mU, task B6): carried from
// ui/src/components/navigation.test.tsx, "SendToMenu" and "SentFromBanner", in meaning, on
// the components that replace them (SendTo of the v0.3 board, F; SentFrom of D6.2). And the
// kit chip's menu as the top bar opens it: Escape gives the focus back to the chip, and the
// arrow keys move through the menu (task B6's follow-ups of B1c-3's review).
import { act } from "preact/test-utils";
import { describe, expect, it, vi } from "vitest";
import { click, expectShownAsText, HOSTILE, render } from "../test/render";
import { KitMenu } from "./KitMenu";
import { SendTo } from "./SearchPanel";
import { SentFrom } from "./SentFrom";
import { onMac } from "./TopBar";
import { Where } from "./Where";

const key = (name: string) =>
  act(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));
  });

describe("Send to, each target and none", () => {
  it("lists each target as a link to it, the likely next one first, then copy and download; or says no task takes the result", () => {
    const onCopy = vi.fn();
    const onDownload = vi.fn();
    const view = render(
      <SendTo
        suggested={[
          { title: "Squint · Check an edit", line: "Source and this result filled in", tone: "volt", href: "#/k/squint/check" },
          { title: HOSTILE, line: "Keeps this edit protected", tone: "copper", href: "#/k/rascal/protect" },
        ]}
        kits={[]}
        onCopy={onCopy}
        onDownload={onDownload}
      />,
    );
    expectShownAsText(view);
    expect(view.all(".send-to__next--first")).toHaveLength(1);
    expect(view.get(".send-to__next--first").getAttribute("href")).toBe("#/k/squint/check");
    expect(view.all("a.send-to__next").map((one) => one.getAttribute("href"))).toEqual(["#/k/squint/check", "#/k/rascal/protect"]);
    click(view.all(".send-to__act")[1]!);
    expect(onCopy).toHaveBeenCalled();
    click(view.all(".send-to__act")[2]!);
    expect(onDownload).toHaveBeenCalled();
    expect(view.text()).not.toContain("No task takes this result.");
    view.rerender(<SendTo suggested={[]} kits={[]} />);
    expect(view.text()).toContain("No task takes this result.");
    view.unmount();
  });
});

describe("the sent draft's first line", () => {
  it("says where the draft came from, as text, and goes back", () => {
    const onBack = vi.fn();
    const view = render(<SentFrom task={HOSTILE} when="25 min ago" tone="copper" onBack={onBack} />);
    expectShownAsText(view);
    expect(view.text()).toBe(`From ${HOSTILE} · 25 min ago‹ Back to the run`);
    expect(view.get(".sent-from__tone").className).toContain("tone--copper");
    click(view.get("button"));
    expect(onBack).toHaveBeenCalled();
    view.unmount();
  });
});

describe("the kit chip's menu", () => {
  const kits = [
    { id: "rascal", name: "Rascal", line: "Edit pictures", tone: "copper" as const },
    { id: "squint", name: "Squint", line: "Check pictures", tone: "volt" as const },
  ];

  it("says the keys of the platform it runs on unless told", () => {
    const view = render(<KitMenu kits={kits} onPick={() => undefined} onHome={() => undefined} />);
    const first = onMac() ? "⌘1" : "Ctrl+1";
    expect(view.all(".kit-menu__key")[0]!.textContent).toBe(first);
    view.rerender(<KitMenu kits={kits} mac={false} onPick={() => undefined} onHome={() => undefined} />);
    expect(view.all(".kit-menu__key").map((one) => one.textContent)).toEqual(["Ctrl+1", "Ctrl+2", "Ctrl+0"]);
    view.unmount();
  });

  it("opens from the chip on the current kit, moves with the arrows, picks, and shuts on Escape with the focus back on the chip", () => {
    const onPick = vi.fn();
    const onHome = vi.fn();
    const view = render(<Where kit={{ name: "Squint", tone: "volt" }} menu={{ kits, current: "squint", onPick, onHome }} />);
    const chip = view.get<HTMLButtonElement>(".where__kit");
    expect(chip.getAttribute("aria-expanded")).toBe("false");
    click(chip);
    expect(chip.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement?.textContent).toContain("Squint");
    key("ArrowDown");
    expect(document.activeElement?.textContent).toContain("Home");
    key("ArrowDown");
    expect(document.activeElement?.textContent).toContain("Rascal");
    key("ArrowUp");
    expect(document.activeElement?.textContent).toContain("Home");
    key("Home");
    expect(document.activeElement?.textContent).toContain("Rascal");
    key("End");
    expect(document.activeElement?.textContent).toContain("Home");
    key("Escape");
    expect(view.all("[role=menu]")).toHaveLength(0);
    expect(document.activeElement).toBe(chip);
    // Escape with the focus still on the chip shuts it too.
    click(chip);
    chip.focus();
    key("Escape");
    expect(view.all("[role=menu]")).toHaveLength(0);
    click(chip);
    click(view.all("[role=menuitem]")[0]!);
    expect(onPick).toHaveBeenCalledWith("rascal");
    expect(view.all("[role=menu]")).toHaveLength(0);
    click(chip);
    act(() => {
      document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    });
    expect(view.all("[role=menu]")).toHaveLength(0);
    view.unmount();
  });
});
