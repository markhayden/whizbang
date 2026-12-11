// @vitest-environment happy-dom
// Each component of the shell and of the states every page has, in each of its states (plan
// mU, task B1c, item 2), read back as text and attributes; and the keyboard check on every
// one: each control the gallery draws can be reached and is named. "kitTone" carries every
// assertion of ui/src/components/navigation.test.tsx's group of that name.
import { describe, expect, it, vi } from "vitest";
import { BADGES } from "../copy/glossary";
import { Gallery, SPEND } from "../gallery/Gallery";
import { meterOf } from "../shell/money";
import { click, expectShownAsText, HOSTILE, render } from "../test/render";
import { Badge, BADGE_KINDS, badgeWords } from "./Badge";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { ErrorCallout } from "./ErrorCallout";
import { InfoTip } from "./InfoTip";
import { kitTone } from "./kitTone";
import { LoadingRows } from "./LoadingRows";
import { NotConnected } from "./NotConnected";
import { NotReady } from "./NotReady";
import { OfflineBand } from "./OfflineBand";
import { PanelToggles } from "./PanelToggles";
import { SpendMeter } from "./SpendMeter";
import { StatusBar } from "./StatusBar";
import { TopBar } from "./TopBar";
import { Where } from "./Where";

describe("kitTone", () => {
  it("gives rascal's and squint's places copper and volt, and any later kit a tone", () => {
    expect(kitTone(0)).toBe("copper");
    expect(kitTone(1)).toBe("volt");
    expect(kitTone(2)).toBe("unsure");
    expect(kitTone(7)).toBe("unsure");
  });
});

describe("Badge", () => {
  it("says every badge word of the glossary, the marks beside them, and how far a run is", () => {
    const words = BADGE_KINDS.map((kind) => badgeWords(kind));
    for (const word of BADGES) expect(words).toContain(word);
    expect(words).toEqual(expect.arrayContaining(["DRAFT", "UNVERIFIED", "EXPERIMENTAL", "APPROVED", "KEY WORKS"]));
    expect(badgeWords("running", 0.4)).toBe("RUNNING · 40%");
    expect(badgeWords("held", undefined, "sure")).toBe("HELD · SURE");
    const view = render(<Badge kind="not-sure" />);
    expect(view.get("span").className).toBe("badge badge--not-sure");
    expect(view.text()).toBe("NOT SURE");
  });
});

describe("Button", () => {
  it("is a button, a link when given an address, named when it shows a mark, and off when disabled", () => {
    const onClick = vi.fn();
    const view = render(<Button kind="main" onClick={onClick}>Remove it</Button>);
    expect(view.get("button").className).toBe("button button--main");
    click(view.get("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
    view.rerender(<Button href="#/models">Models</Button>);
    expect(view.get("a").getAttribute("href")).toBe("#/models");
    view.rerender(<Button kind="square" label="More">⋯</Button>);
    expect(view.get("button").getAttribute("aria-label")).toBe("More");
    view.rerender(<Button href="#/models" disabled>Models</Button>);
    expect(view.all("a")).toHaveLength(0);
    expect(view.get<HTMLButtonElement>("button").disabled).toBe(true);
  });
});

describe("InfoTip", () => {
  it("opens the glossary's words for its term on a click, and shuts on Escape", () => {
    const view = render(<InfoTip term="fill" link={{ label: "Compare fill models", href: "#/models" }} />);
    expect(view.all("[role=tooltip]")).toHaveLength(0);
    click(view.get("button"));
    expect(view.get("[role=tooltip]").textContent).toContain('What "fill" means');
    expect(view.text()).toContain("A fill model paints over the masked area");
    expect(view.get(".info__link").getAttribute("href")).toBe("#/models");
    expect(view.get("button").getAttribute("aria-describedby")).toBe(view.get("[role=tooltip]").id);
    view.get("button").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    view.rerender(<InfoTip term="fill" />);
    expect(view.get("button").getAttribute("aria-expanded")).toBe("false");
  });
  it("shows nothing for a term the glossary does not have", () => {
    const view = render(<InfoTip term="lasso" />);
    expect(view.root.childNodes).toHaveLength(0);
  });
});

describe("SpendMeter", () => {
  it("says counted of the allowance over its bar, and opens what is charged, held and unresolved", () => {
    const view = render(<SpendMeter meter={meterOf(SPEND.exact!)} href="#/models" />);
    expect(view.get(".spend__figures").textContent).toBe("$0.37of $100");
    expect(view.get("a").getAttribute("aria-label")).toBe("$0.37 of $100");
    expect(view.get<HTMLElement>(".spend__fill").style.width).toBe("0.4%");
    view.get("a").dispatchEvent(new FocusEvent("focus"));
    view.rerender(<SpendMeter meter={meterOf(SPEND.exact!)} href="#/models" />);
    expect(view.all(".spend__line").map((line) => line.textContent)).toEqual(["Counted$0.37", "Charged$0.33", "Held$0.04", "Unresolved$0.00beside, not added"]);
    view.rerender(<SpendMeter meter={meterOf(SPEND.atLeast!)} />);
    expect(view.get(".spend__counted").textContent).toBe("at least $0.37");
    view.rerender(<SpendMeter meter={meterOf(SPEND.none!)} />);
    expect(view.get(".spend__of").textContent).toBe("no allowance");
    view.rerender(<SpendMeter meter={null} />);
    expect(view.all("a")).toHaveLength(0);
  });
});

describe("Where and PanelToggles", () => {
  it("names the kit in its tone and the task, each opening its menu, and nothing on a page with no kit", () => {
    const onKit = vi.fn();
    const onTask = vi.fn();
    const view = render(<Where kit={{ name: "Rascal", tone: "copper" }} task={HOSTILE} onKit={onKit} onTask={onTask} />);
    expectShownAsText(view);
    expect(view.get(".where__tone").className).toContain("tone--copper");
    click(view.get(".where__kit"));
    click(view.get(".where__task"));
    expect([onKit.mock.calls.length, onTask.mock.calls.length]).toEqual([1, 1]);
    view.rerender(<Where kit={{ name: "Squint", tone: "volt" }} />);
    expect(view.text()).toBe("Squint▾");
    view.rerender(<Where />);
    expect(view.text()).toBe("");
  });
  it("presses each toggle while its panel is open", () => {
    const onLeft = vi.fn();
    const view = render(<PanelToggles left right={false} onLeft={onLeft} onRight={() => {}} />);
    const [left, right] = view.all("button");
    expect([left!.getAttribute("aria-pressed"), right!.getAttribute("aria-pressed")]).toEqual(["true", "false"]);
    expect(left!.getAttribute("aria-label")).toBe("Left panel [");
    click(left!);
    expect(onLeft).toHaveBeenCalled();
  });
});

describe("TopBar and StatusBar", () => {
  it("lays out the wordmark, where you are, search, the links, the meter and ⋯ with its pages", () => {
    const onSearch = vi.fn();
    const view = render(
      <TopBar homeHref="#/" where={<Where kit={{ name: "Rascal", tone: "copper" }} task="Remove at a place" />} links={[{ label: "History", href: "#/history", current: true }]} meter={meterOf(SPEND.exact!)} menu={[{ label: "Models", href: "#/models" }]} onSearch={onSearch} mac />,
    );
    expect(view.text()).toBe("whizbangRascal▾/Remove at a place ▾Search⌘KHistory$0.37of $100⋯");
    expect(view.get(".top-bar__link--current").getAttribute("aria-current")).toBe("page");
    click(view.get(".top-bar__search"));
    expect(onSearch).toHaveBeenCalled();
    expect(view.all("[role=menu]")).toHaveLength(0);
    click(view.get(".top-bar__more"));
    expect(view.all("[role=menuitem]").map((item) => item.getAttribute("href"))).toEqual(["#/models"]);
  });
  it("says whether the host answers, the store, each backend and the version", () => {
    const view = render(<StatusBar reach="ready" store="/data/whizbang" version="0.1.0" backends={[{ name: "bria", ready: true }, { name: "sam3", ready: false }]} />);
    expect(view.text()).toBe("● ready · store /data/whizbang · bria ● · sam3 ● not readywhizbang 0.1.0");
    expect(view.all(".status-bar__dot--ready")).toHaveLength(2);
    view.rerender(<StatusBar reach="refused" />);
    expect(view.get("[role=status]").textContent).toBe("● not connected");
  });
});

describe("the states every page has", () => {
  it("says an error in plain words with its fix, the engine's words under Details", () => {
    const view = render(<ErrorCallout facts="labels · 2.7 s · nothing spent" said={HOSTILE} hint="Close ones it knows: chair" details="unknown class" action={<Button kind="main">Pick from its list</Button>} />);
    expectShownAsText(view);
    expect(view.get("[role=alert]").textContent).toContain("ERROR");
    expect(view.all(".callout__engine")).toHaveLength(0);
    click(view.get(".callout__details"));
    expect(view.get(".callout__engine").textContent).toBe("unknown class");
    view.rerender(<ErrorCallout kind="stopped" facts="fill · nothing sent" said="stopped" />);
    expect(view.text()).toContain("STOPPED BEFORE SENDING");
  });
  it("says the connection is lost, when it tries again, and tries at once", () => {
    const onTry = vi.fn();
    const view = render(<OfflineBand seconds={4} onTry={onTry} />);
    expect(view.text()).toBe("Can't reach whizbang on this Mac. Trying again in 4 s. Runs already started keep going.is whizbang play still running?Try now");
    click(view.get("button"));
    expect(onTry).toHaveBeenCalled();
    view.rerender(<OfflineBand seconds={null} onTry={onTry} />);
    expect(view.text()).toContain("Trying again now.");
  });
  it("says the page isn't connected and the way back, with the host's words under Details and no Try again", () => {
    const view = render(<NotConnected details="Run whizbang play again, which opens the page with a new one." />);
    expect(view.get("h1").textContent).toBe("This page isn't connected to whizbang");
    expect(view.get("code").textContent).toBe("whizbang play");
    expect(view.get<HTMLElement>(".not-connected__engine").hidden).toBe(true);
    click(view.get(".not-connected__details"));
    expect(view.get<HTMLElement>(".not-connected__engine").hidden).toBe(false);
    expect(view.all("button").map((button) => button.textContent)).toEqual(["Details"]);
  });
  it("says what is not ready and how far a download is", () => {
    const view = render(<NotReady place="FORM · segment" title="SAM 3 isn't on this Mac yet" progress={{ share: 0.62, said: "2.0 of 3.2 GB" }} said="You can fill in the form now." />);
    expect(view.get("[role=progressbar]").getAttribute("aria-valuenow")).toBe("62");
    view.rerender(<NotReady place="FORM · labels" title={HOSTILE} said="none" />);
    expectShownAsText(view);
    expect(view.all("[role=progressbar]")).toHaveLength(0);
  });
  it("says what will appear when there is nothing, and the one way to make it appear", () => {
    const view = render(<EmptyState place="HISTORY" title="No runs yet" said="Every run you start is listed here." action={{ label: "Pick a kit ›", href: "#/" }} />);
    expect(view.text()).toBe("HISTORYNo runs yetEvery run you start is listed here.Pick a kit ›");
    expect(view.get("a").getAttribute("href")).toBe("#/");
  });
  it("shows nothing under 300 ms, grey rows after, and what it is doing past 3 s", () => {
    vi.useFakeTimers();
    try {
      const view = render(<LoadingRows doing="Reading the store" />);
      expect(view.all(".loading__row")).toHaveLength(0);
      vi.advanceTimersByTime(300);
      view.rerender(<LoadingRows doing="Reading the store" />);
      expect(view.all(".loading__row")).toHaveLength(3);
      expect(view.text()).toBe("");
      vi.advanceTimersByTime(2700);
      view.rerender(<LoadingRows doing="Reading the store" />);
      expect(view.text()).toBe("Reading the store");
      view.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the gallery's keyboard and names", () => {
  it("draws every control reachable by the keyboard and named, with no order of its own", () => {
    const view = render(<Gallery />);
    const controls = view.all("button, a, [role=separator], [tabindex]");
    expect(controls.length).toBeGreaterThan(20);
    for (const control of controls) {
      const name = control.getAttribute("aria-label") ?? control.textContent?.trim() ?? "";
      expect(name.length, control.outerHTML).toBeGreaterThan(0);
      if (control.tagName === "A") expect(control.getAttribute("href"), control.outerHTML).not.toBeNull();
      expect(Number(control.getAttribute("tabindex") ?? "0"), control.outerHTML).toBeLessThanOrEqual(0);
    }
    expect(view.all("img:not([alt])")).toHaveLength(0);
  });
});
