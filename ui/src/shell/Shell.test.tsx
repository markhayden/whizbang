// @vitest-environment happy-dom
// The shell in its states (plan mU, task B1c, item 1): a page of one column and of three,
// the rails, the toggles, the edges, lost the connection, not connected, Home's status.
import { describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import { click, render } from "../test/render";
import type { PageView } from "../pages/route-registry";
import { startOf, type Panel, type Side } from "./panels";
import { Shell, type ShellProps } from "./Shell";

const three: PageView = {
  where: { kit: { name: "Rascal", tone: "copper" }, task: "Remove at a place" },
  left: { title: "Remove at a place", content: <p>the form</p>, rail: <span>Remove at a place</span> },
  main: <p>the picture</p>,
  right: { title: "What was done", content: <p>the steps</p>, rail: <span>What was done</span> },
};

function props(more: Partial<ShellProps> = {}): ShellProps {
  return {
    reach: "ready",
    view: three,
    links: [],
    menu: [],
    meter: null,
    panels: { left: startOf("left", 1440), right: startOf("right", 1440) },
    onPanels: () => {},
    ...more,
  };
}

describe("Shell", () => {
  it("lays a page of three columns out at the frames' widths, with toggles for its panels", () => {
    const view = render(<Shell {...props()} />);
    expect(view.all("aside").map((aside) => aside.style.width)).toEqual(["380px", "320px"]);
    expect(view.get("main").textContent).toBe("the picture");
    expect(view.all(".toggles__button").map((button) => button.getAttribute("aria-pressed"))).toEqual(["true", "true"]);
    expect(view.text()).toContain("Rascal▾/Remove at a place ▾");
  });

  it("shuts a panel to its rail, which keeps its title and opens it again", () => {
    const onPanels = vi.fn<(side: Side, panel: Panel) => void>();
    const view = render(<Shell {...props({ onPanels, panels: { left: startOf("left", 1359), right: startOf("right", 1359) } })} />);
    expect(view.all("aside").map((aside) => aside.style.width)).toEqual(["44px", "44px"]);
    const open = view.get(".columns__rail--left button");
    expect(open.getAttribute("aria-label")).toBe("Remove at a place");
    click(open);
    expect(onPanels).toHaveBeenCalledWith("left", { open: true, width: 380 });
    click(view.all(".toggles__button")[1]!);
    expect(onPanels).toHaveBeenLastCalledWith("right", { open: true, width: 320 });
  });

  it("moves a panel's edge with the arrow keys and puts back its width on a double-click", () => {
    const onPanels = vi.fn<(side: Side, panel: Panel) => void>();
    const view = render(<Shell {...props({ onPanels })} />);
    const [left, right] = view.all("[role=separator]");
    expect(left!.getAttribute("aria-valuenow")).toBe("380");
    act(() => {
      left!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      right!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
      left!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    expect(onPanels.mock.calls).toEqual([
      ["left", { open: true, width: 396 }],
      ["right", { open: true, width: 336 }],
      ["left", { open: true, width: 380 }],
    ]);
  });

  it("lays a page of one column out with no panels and no toggles", () => {
    const view = render(<Shell {...props({ view: { main: <p>home</p> } })} />);
    expect(view.all("aside")).toHaveLength(0);
    expect(view.all(".toggles")).toHaveLength(0);
    expect(view.get(".shell__page").textContent).toBe("home");
  });

  it("greys the page under the lost-connection band, and asks again at once from it", () => {
    const onRetry = vi.fn();
    const view = render(<Shell {...props({ reach: "offline", retryIn: 3, onRetry })} />);
    expect(view.get("[role=status]").textContent).toContain("Trying again in 3 s.");
    expect(view.get(".offline__said").getAttribute("aria-live")).toBe("off");
    expect(view.all("[role=alert]")).toHaveLength(0);
    expect(view.get(".shell__body").hasAttribute("inert")).toBe(true);
    click(view.get(".offline button"));
    expect(onRetry).toHaveBeenCalled();
  });

  it("shows only Not connected when the host refuses the page's key", () => {
    const view = render(<Shell {...props({ reach: "refused", refusal: "Run whizbang play again, which opens the page with a new one." })} />);
    expect(view.all(".top-bar")).toHaveLength(0);
    expect(view.get("[role=alert]").textContent).toContain("This page isn't connected to whizbang");
    expect(view.get("[role=alert]").textContent).toContain("Run whizbang play again");
  });

  it("shows Home's status bar when given it, with the host's facts", () => {
    const view = render(<Shell {...props({ view: null, status: { store: "/s", version: "0.1.0" } })} />);
    expect(view.get("[role=status]").textContent).toBe("● ready · store /s");
    expect(view.all("[role=status]")).toHaveLength(1);
  });
});
