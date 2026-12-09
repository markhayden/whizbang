// @vitest-environment happy-dom
// The board's section 8, the components v1.0 keeps where they were approved (plan mU, task
// B1c-3), each in the states the gallery draws, read back as text and attributes. Three groups
// carry every assertion of ui/src/components/navigation.test.tsx's groups, in meaning:
// "where you are and Search" (Breadcrumb), "the kit menu" (KitSwitcher) and "the top bar,
// the wordmark and the brand art" (TopBar, Wordmark and BrandArt).
import { describe, expect, it, vi } from "vitest";
import { KeptSections, MASK_STATES } from "../gallery/Kept";
import { meterOf, type SpendAnswer } from "../shell/money";
import { click, expectShownAsText, HOSTILE, input, render } from "../test/render";
import { BrandArt } from "./BrandArt";
import { LayerKey, SpotPin, ViewSwitch, Zoom } from "./Canvas";
import { CheckMark, CHECKS } from "./CheckMark";
import { Checkbox, Menu, Slider, Stepper, Switch } from "./Controls";
import { Clipped, EditBox, PlaceChip, PlaceField, ToolPalette } from "./DrawnInputs";
import { BlindSpot, chartPath, FactTable, MeasureBar, RowChart, WorstSpots } from "./Evidence";
import { FoundPicker } from "./FoundPicker";
import { KitMenu, kitKey } from "./KitMenu";
import { Legend } from "./Legend";
import { MaskView } from "./MaskView";
import { PlaceOutline } from "./PlaceOutline";
import { SearchPanel, SendTo } from "./SearchPanel";
import { Segmented } from "./Segmented";
import { StepChain, StepFailed } from "./StepChain";
import { TaskIntro, TaskIntroShort } from "./TaskIntro";
import { TopBar } from "./TopBar";
import { UseIt } from "./UseIt";
import { footprint, ViewFootprint } from "./ViewFootprint";
import { Where } from "./Where";
import { Wordmark } from "./Wordmark";

const books = (spent: number, held: number, exactly = true, allowance: number | null = 25): SpendAnswer => ({
  epoch: allowance === null ? 0 : 1,
  allowance,
  counted: { exactly, sum: { usd: spent + held } },
  charged: { usd: spent },
  held: { usd: held },
  unresolved: { usd: 0 },
  left: (allowance ?? 0) - spent - held,
});

const PLACE = { left: 200, top: 800, width: 255, height: 195, picture: { width: 1024, height: 1024 } };

describe("where you are and Search", () => {
  it("names the kit and the task, each opening its menu, beside Search ⌘K, and no task where there is none", () => {
    const onKit = vi.fn();
    const onTask = vi.fn();
    const onSearch = vi.fn();
    const view = render(<TopBar homeHref="#/" where={<Where kit={{ name: "Rascal", tone: "copper" }} task="Remove, checked" onKit={onKit} onTask={onTask} />} links={[]} meter={null} menu={[]} onSearch={onSearch} mac />);
    expect(view.get(".top-bar__where").textContent).toBe("Rascal▾/Remove, checked ▾");
    expect(view.get(".top-bar__search").textContent).toBe("Search⌘K");
    click(view.get(".where__kit"));
    click(view.get(".where__task"));
    click(view.get(".top-bar__search"));
    expect([onKit, onTask, onSearch].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 1]);
    expect(view.get(".where__kit").getAttribute("aria-haspopup")).toBe("menu");
    view.rerender(<Where kit={{ name: "Squint", tone: "volt" }} />);
    expect(view.all(".where__task")).toHaveLength(0);
    expect(view.get(".where__tone").className).toContain("tone--volt");
  });
});

describe("the kit menu", () => {
  it("lists the kits with ⌘1 to ⌘9 and Home with ⌘0, the current one marked", () => {
    expect([kitKey(0), kitKey(8), kitKey(9), kitKey(0, false)]).toEqual(["⌘1", "⌘9", undefined, "Ctrl+1"]);
    const onPick = vi.fn();
    const onHome = vi.fn();
    const view = render(
      <KitMenu
        kits={[
          { id: "rascal", name: "Rascal", line: "Edit pictures", tone: "copper" },
          { id: "squint", name: HOSTILE, line: "Check pictures", tone: "volt" },
        ]}
        current="rascal"
        note="same picture stays open"
        mac
        onPick={onPick}
        onHome={onHome}
      />,
    );
    expectShownAsText(view);
    expect(view.all(".kit-menu__line").map((el) => el.textContent)).toEqual(["Edit pictures · current", "Check pictures · same picture stays open"]);
    expect(view.all(".kit-menu__key").map((el) => el.textContent)).toEqual(["⌘1", "⌘2", "⌘0"]);
    expect(view.all("[aria-current=true]").map((el) => el.textContent)).toEqual(["RascalEdit pictures · current⌘1"]);
    const items = view.all("[role=menuitem]");
    click(items[1]!);
    expect(onPick).toHaveBeenCalledWith("squint");
    click(view.get(".kit-menu__home"));
    expect(onHome).toHaveBeenCalled();
  });
});

describe("the top bar, the wordmark and the brand art", () => {
  it("lays out the wordmark, where you are, search, the pages and the spend of the allowance, in each state of the books", () => {
    const onSearch = vi.fn();
    const links = [
      { label: "History", href: "#/history", current: true },
      { label: "Models", href: "#/models" },
    ];
    const view = render(<TopBar homeHref="#/" where={<span>Home</span>} links={links} meter={meterOf(books(2.39, 0, true, 10))} menu={[]} onSearch={onSearch} mac />);
    expect(view.text()).toBe("whizbangHomeSearch⌘KHistoryModels$2.39of $10⋯");
    expect(view.get(".top-bar__link--current").textContent).toBe("History");
    click(view.get(".top-bar__search"));
    expect(onSearch).toHaveBeenCalled();
    // No meter until the books are read; a store no reset has given an allowance says so.
    view.rerender(<TopBar homeHref="#/" links={links} meter={null} menu={[]} mac />);
    expect(view.all(".spend")).toHaveLength(1);
    expect(view.all(".spend__of")).toHaveLength(0);
    view.rerender(<TopBar homeHref="#/" links={links} meter={meterOf(books(0, 0, true, null))} menu={[]} mac />);
    expect(view.get(".spend__of").textContent).toBe("no allowance");
    // A run going holds part of it, apart from what is charged; a count that is only a bound says so.
    view.rerender(<TopBar homeHref="#/" links={links} meter={meterOf(books(7.07, 5.93))} menu={[]} mac />);
    view.get(".spend").dispatchEvent(new FocusEvent("focus"));
    view.rerender(<TopBar homeHref="#/" links={links} meter={meterOf(books(7.07, 5.93))} menu={[]} mac />);
    expect(view.all(".spend__line").slice(0, 3).map((line) => line.textContent)).toEqual(["Counted$13.00", "Charged$7.07", "Held$5.93"]);
    expect(view.get(".spend__of").textContent).toBe("of $25");
    view.rerender(<TopBar homeHref="#/" links={links} meter={meterOf(books(7.07, 0, false))} menu={[]} mac />);
    expect(view.get(".spend__counted").textContent).toBe("at least $7.07");
  });
  it("sets the wordmark in type until the art is committed, then shows the art", () => {
    const view = render(<Wordmark />);
    expect(view.get(".wordmark--type").textContent).toBe("whizbang");
    view.rerender(<Wordmark src="/brand/wordmark.svg" size="home" />);
    expect(view.get("img").getAttribute("alt")).toBe("whizbang");
    view.rerender(<TopBar homeHref="#/" wordmark="/brand/wordmark.svg" links={[]} meter={null} menu={[]} mac />);
    expect(view.get(".top-bar__wordmark img").getAttribute("alt")).toBe("whizbang");
  });
  it("leaves an empty frame where the art goes, and shows the art once there", () => {
    const view = render(<BrandArt kind="crew" alt="" />);
    expect(view.get("[data-brand-slot=crew]").className).toContain("brand-art--empty");
    expect(view.all("img")).toHaveLength(0);
    view.rerender(<BrandArt kind="emblem" alt="the emblem" src="/brand/emblem.webp" />);
    expect(view.get("[data-brand-slot=emblem]").className).not.toContain("brand-art--empty");
    expect(view.get("img").getAttribute("alt")).toBe("the emblem");
  });
});

describe("the status set and the segmented switch", () => {
  it("gives each outcome its own shape and word, and marks the view shown", () => {
    const view = render(
      <div>
        {CHECKS.map((check) => (
          <CheckMark check={check} key={check} />
        ))}
      </div>,
    );
    expect(view.all(".check-glyph").map((glyph) => [glyph.getAttribute("aria-label"), glyph.querySelectorAll("path").length])).toEqual([
      ["Held", 1],
      ["Not sure", 1],
      ["Failed", 1],
    ]);
    expect(view.all(".check-glyph__half")).toHaveLength(1);
    const onPick = vi.fn();
    view.rerender(<Segmented label="Use it" current="a" segments={[{ id: "a", label: "In whizbang" }, { id: "b", label: "In your app" }]} onPick={onPick} />);
    expect(view.all("[aria-pressed=true]").map((one) => one.textContent)).toEqual(["In whizbang"]);
    click(view.all("button")[1]!);
    expect(onPick).toHaveBeenCalledWith("b");
  });
});

describe("the task intro", () => {
  it("says the kit and kind, what it does, what it is for and not for, and its limit; and its short form", () => {
    const view = render(<TaskIntro kit="Rascal" tone="copper" kind="Edit" title="Remove at a place" said={HOSTILE} useFor="a bike" notFor="a scratch" limit="The fill is invented." />);
    expectShownAsText(view);
    expect(view.get(".intro__kit").textContent).toBe("RASCAL · EDIT");
    expect(view.all(".intro__use").map((use) => use.textContent)).toEqual(["Use it fora bike", "Not fora scratch"]);
    expect(view.get(".intro__limit").textContent).toBe("LimitThe fill is invented.");
    view.rerender(<TaskIntro kit="Squint" tone="volt" kind="Check" title="Check an edit" said="Judges it." />);
    expect(view.all(".intro__uses, .intro__limit")).toHaveLength(0);
    view.rerender(<TaskIntroShort title="Remove at a place" said="Paints out what you boxed." about="#/about" />);
    expect(view.get(".intro__about").getAttribute("href")).toBe("#/about");
    expect(view.text()).toBe("Remove at a placePaints out what you boxed. About this task");
  });
});

describe("the step chain", () => {
  it("numbers each step with what it made, opens its own run, rings the one shown, and says why a step didn't run", () => {
    const steps = [
      { name: "Place", line: "your box · 0.1 s", href: "#/r/1" },
      { name: "Fill", line: HOSTILE, href: "#/r/2" },
    ];
    const view = render(<StepChain steps={steps} current={1} />);
    expectShownAsText(view);
    expect(view.all(".chain__name").map((name) => name.textContent)).toEqual(["1 · Place", "2 · Fill"]);
    expect(view.all("a").map((a) => a.getAttribute("href"))).toEqual(["#/r/1", "#/r/2"]);
    expect(view.all(".chain__arrow")).toHaveLength(1);
    expect(view.get("[aria-current=step]").textContent).toContain("2 · Fill");
    const onApprove = vi.fn();
    view.rerender(<StepFailed number={4} name="Fill" said="fal isn't approved to receive pictures." action={{ label: "Approve fal", onClick: onApprove }} />);
    expect(view.get("[role=alert]").textContent).toBe("✕4 · Fill didn't runfal isn't approved to receive pictures.Approve fal");
    click(view.get(".step-failed__action"));
    expect(onApprove).toHaveBeenCalled();
  });
});

describe("the drawn inputs", () => {
  it("draws with a tool by its key, shows the place on its picture or says it is required, edits it as numbers, and says when it was clipped", () => {
    const onPick = vi.fn();
    const view = render(<ToolPalette current="box" onPick={onPick} />);
    expect(view.all(".palette__tool").map((tool) => [tool.textContent, tool.getAttribute("aria-pressed")])).toEqual([
      ["BoxB", "true"],
      ["ShapeP", "false"],
      ["BrushS", "false"],
      ["LineL", "false"],
      ["Point.", "false"],
      ["Movespace", "false"],
    ]);
    click(view.all(".palette__tool")[2]!);
    expect(onPick).toHaveBeenCalledWith("brush");
    const onClear = vi.fn();
    view.rerender(<PlaceField label="Where" place={PLACE} onClear={onClear} />);
    expect(view.text()).toBe("Wheredrawn on the pictureBox · 255 × 195from 200, 800EditClear");
    expect(view.get<HTMLElement>(".thumb__box").style.left).toBe("19.5%");
    click(view.get(".place-field__clear"));
    expect(onClear).toHaveBeenCalled();
    view.rerender(<PlaceField label="Where" />);
    expect(view.text()).toBe("WhererequiredDrag a box on the picture, or press B");
    const onChange = vi.fn();
    view.rerender(<EditBox place={PLACE} onChange={onChange} />);
    expect(view.all<HTMLInputElement>("input").map((field) => field.value)).toEqual(["200", "800", "255", "195"]);
    input(view.all<HTMLInputElement>("input")[2]!, "300");
    expect(onChange).toHaveBeenCalledWith("width", 300);
    expect(view.get(".edit-box__note").textContent).toBe("Pixels on the 1024 × 1024 picture. The box moves as you type.");
    view.rerender(<Clipped width={124} height={124} />);
    expect(view.text()).toBe("ClippedYour box ran past the picture's edge; it was trimmed to 124 × 124.");
    view.rerender(<PlaceChip place={PLACE} />);
    expect(view.text()).toBe("Box 255 × 195· show on canvas");
  });
});

describe("the canvas controls", () => {
  it("switches the view, states the size with the zoom, and toggles layers, an empty one struck through", () => {
    const onPick = vi.fn();
    const view = render(<ViewSwitch current="mask" views={[{ id: "before", label: "Before" }, { id: "compare", label: "Compare", more: true }, { id: "mask", label: "Mask" }]} onPick={onPick} />);
    expect(view.all("button").map((one) => [one.textContent, one.getAttribute("aria-pressed")])).toEqual([
      ["Before", "false"],
      ["Compare ▾", "false"],
      ["Mask", "true"],
    ]);
    click(view.all("button")[0]!);
    expect(onPick).toHaveBeenCalledWith("before");
    view.rerender(<Zoom width={1024} height={1024} zoom={0.51} fit />);
    expect(view.get(".zoom__size").textContent).toBe("1024 × 1024 · 51%");
    expect(view.get("[aria-pressed=true]").textContent).toBe("fit");
    const onToggle = vi.fn();
    view.rerender(
      <LayerKey
        layers={[
          { look: "painted", label: "Painted", on: true },
          { look: "kept-out", label: "Kept out", on: false, empty: true },
        ]}
        onToggle={onToggle}
      />,
    );
    expect(view.all("s").map((struck) => struck.textContent)).toEqual(["Kept out"]);
    expect(view.text()).toContain("nothing in this layer");
    click(view.all("button")[1]!);
    expect(onToggle).toHaveBeenCalledWith("kept-out");
    view.rerender(<SpotPin number={1} worst />);
    expect(view.get(".spot-pin--worst").textContent).toBe("1");
  });
});

describe("evidence and the legend", () => {
  it("puts each number beside its proof: its bar and threshold, a chart by row, the worst spots numbered, facts with their size, and the blind spot", () => {
    const view = render(<MeasureBar name="Brightness jumps at the seam" value="4.8 ΔL" share={0.64} threshold={0.4} note="Off: over 3.0" off />);
    expect(view.get("[role=meter]").getAttribute("aria-valuetext")).toBe("4.8 ΔL");
    expect(view.get<HTMLElement>(".measure__fill").style.width).toBe("64%");
    expect(view.get<HTMLElement>(".measure__threshold").style.left).toBe("40%");
    expect(view.all(".measure--off")).toHaveLength(1);
    expect(chartPath([0, 3, 6], 6, 100, 90)).toBe("M0 90 L50 45 L100 0");
    view.rerender(<RowChart title="Brightness jump, row by row" values={[1, 5, 1]} max={6} threshold={3} spots={[{ number: 1, at: 1 }]} rows={1920} />);
    expect(view.get(".row-chart__axis").textContent).toBe("row 0 (top)threshold 3.0row 1919");
    expect(view.all(".row-chart__spot--worst")).toHaveLength(1);
    view.rerender(<WorstSpots spots={[{ number: 1, line: "rows 120–180 · 4.8" }, { number: 2, line: HOSTILE }]} />);
    expectShownAsText(view);
    expect(view.all(".spots__number").map((n) => n.textContent)).toEqual(["1", "2"]);
    expect(view.all(".spots__spot--worst")).toHaveLength(1);
    view.rerender(<FactTable facts={[{ label: "Shifted", value: "144 px right", size: "large" }, { label: "Turned", value: "0°", size: "fine" }]} />);
    expect(view.all("tr").map((row) => row.textContent)).toEqual(["Shifted144 px rightLARGE", "Turned0°FINE"]);
    view.rerender(<BlindSpot said="change_map can't see a colour change on a flat wall." />);
    expect(view.text()).toBe("Blind spotchange_map can't see a colour change on a flat wall.");
  });
  it("makes each series its colour and its filter, faded when off, and a measure with no chart says so", () => {
    const onToggle = vi.fn();
    const view = render(
      <Legend
        series={[
          { name: "Continuity", term: "continuity", typical: "2.0", worst: "26.8", on: true, spot: 1 },
          { name: "Texture", term: "texture", typical: "1.1×", worst: "7.0×", on: false },
          { name: "Drift", term: "drift", typical: "0.8", worst: "0 out", on: true, noChart: true },
        ]}
        onToggle={onToggle}
      />,
    );
    const boxes = view.all<HTMLInputElement>("input[type=checkbox]");
    expect(boxes.map((box) => [box.getAttribute("aria-label"), box.checked])).toEqual([
      ["Continuity", true],
      ["Texture", false],
    ]);
    expect(boxes[0]!.className).toContain("legend__box--volt");
    expect(view.all(".legend__row--off .legend__name").map((name) => name.textContent)).toEqual(["Texture"]);
    expect(view.get(".legend__no-chart").textContent).toBe(" no chart");
    expect(view.all(".info__mark")).toHaveLength(3);
    expect(view.all(".spot-number").map((n) => n.textContent)).toEqual(["1"]);
    boxes[1]!.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onToggle).toHaveBeenCalledWith("Texture");
  });
});

describe("standard controls", () => {
  it("is each the platform's own control, named, with its state", () => {
    const onChange = vi.fn();
    const view = render(
      <div>
        <Checkbox label="Stop before fill" checked />
        <Switch label="Show the mask" on={false} onChange={onChange} />
        <Slider label="Soften the edge" value={4} min={0} max={12} said="4 px" ends={["crisp", "soft"]} />
        <Stepper label="Most attempts" value={1} min={1} max={5} onChange={onChange} />
      </div>,
    );
    expect(view.get<HTMLInputElement>("input[type=checkbox]:not([role])").checked).toBe(true);
    expect(view.get("[role=switch]").closest("label")?.textContent).toBe("Show the mask");
    expect(view.get("input[type=range]").getAttribute("aria-valuetext")).toBe("4 px");
    expect(view.get(".slider__ends").textContent).toBe("crispsoft");
    const [less, more] = view.all<HTMLButtonElement>(".stepper__step");
    expect([less!.disabled, more!.disabled]).toEqual([true, false]);
    click(more!);
    expect(onChange).toHaveBeenCalledWith(2);
    const onDelete = vi.fn();
    view.rerender(<Menu label="Run" lines={[{ label: "Run again", key: "R" }, { label: "Delete run", danger: true, apart: true, onPick: onDelete }]} />);
    expect(view.all("[role=menuitem]").map((item) => item.textContent)).toEqual(["Run againR", "Delete run"]);
    expect(view.all(".board-menu__rule")).toHaveLength(1);
    click(view.get(".board-menu__item--danger"));
    expect(onDelete).toHaveBeenCalled();
  });
});

describe("search and Send to", () => {
  it("groups what is found by kind, the picked row first with ↵, and puts the suggested next step first", () => {
    const view = render(
      <SearchPanel
        words="brick"
        found={{
          tasks: [{ title: "Repair a spot", tone: "copper", aside: "for a stain", href: "#/t" }],
          pictures: { names: ["a", "b", "c", "d"], count: 5, href: "#/p" },
          examples: [],
          tools: [{ name: "tighten", aside: HOSTILE, href: "#/tool" }],
        }}
      />,
    );
    expectShownAsText(view);
    expect(view.all(".search__title").map((title) => title.textContent)).toEqual(["TASKS", "PICTURES · 5", "TOOLS"]);
    expect(view.get(".search__row--picked").textContent).toBe("Repair a spotfor a stain↵");
    expect(view.all(".search__picture")).toHaveLength(3);
    expect(view.get(".search__more").textContent).toBe("+2");
    view.rerender(<SendTo suggested={[{ title: "Check this edit", line: "Squint judges it", tone: "volt", href: "#/c" }]} kits={[{ name: "Rascal", count: 7, some: ["Repair a spot", "Repair a scratch"], href: "#/r" }]} />);
    expect(view.all("[role=menuitem]").map((item) => item.textContent)).toEqual(["Check this editSquint judges it", "RASCAL · 7Repair a spot · Repair a scratch · +5", "Save to pictures", "Copy as command", "Download"]);
    expect(view.get(".send-to__next--first").textContent).toContain("Check this edit");
  });
});

describe("the mask view", () => {
  it("draws the mask and each layer from its image, or the mask alone", () => {
    const view = render(<MaskView label="Grown" mask="/m.png" edge="/e.png" layers={{ added: "/a.png", "edge-before": "/b.png" }} />);
    expect(view.get("[role=img]").getAttribute("aria-label")).toBe("Grown");
    expect(view.all("[data-layer]").map((layer) => layer.getAttribute("data-layer"))).toEqual(["added", "edge-before"]);
    expect(view.get<HTMLElement>(".mask-view__veil").getAttribute("style")).toContain('url("/m.png")');
    expect(view.get<HTMLElement>(".mask-view__added").getAttribute("style")).toContain('url("/a.png")');
    view.rerender(<MaskView label="Mask only" mask="/m.png" only />);
    expect(view.all(".mask-view__dim, .mask-view__veil")).toHaveLength(0);
    expect(view.all(".mask-view__white")).toHaveLength(1);
    expect(MASK_STATES.map((state) => state.title)).toEqual(["A new mask", "Grown", "Shrunk", "Gaps closed", "Holes plugged", "Soft edge", "Kept out", "Mask only"]);
  });
});

describe("found things, places and a view's footprint", () => {
  it("ticks found things by number with how sure and how much, outlines a place with its size, and draws a view at both edges when it wraps", () => {
    const onToggle = vi.fn();
    const view = render(
      <FoundPicker
        found={[
          { name: "sun lounger", sure: 0.95, share: 0.011, picked: true },
          { name: HOSTILE, sure: 0.94, share: 0.004, picked: false },
        ]}
        onToggle={onToggle}
      />,
    );
    expectShownAsText(view);
    expect(view.all(".found__name").map((name) => name.textContent)).toEqual(["1 · sun lounger", `2 · ${HOSTILE}`]);
    expect(view.all(".found__figures").map((figures) => figures.textContent)).toEqual(["sure 95% · 1.1%", "sure 94% · 0.4%"]);
    expect(view.all<HTMLInputElement>("input").map((box) => box.checked)).toEqual([true, false]);
    click(view.all("input")[1]!);
    expect(onToggle).toHaveBeenCalledWith(1);
    view.rerender(<PlaceOutline box={{ left: 0.4, top: 0.36, width: 0.19, height: 0.28 }} size="72 × 84" />);
    expect(view.all(".place-outline__handle")).toHaveLength(4);
    expect(view.get(".place-outline__size").textContent).toBe("72 × 84");
    expect(footprint({ facing: 0, tilt: 0, field: 90 })).toEqual([{ left: 0.375, width: 0.25, top: 0.25, height: 0.5 }]);
    expect(footprint({ facing: 180, tilt: 0, field: 90 })).toEqual([
      { left: 0.875, width: 0.125, top: 0.25, height: 0.5 },
      { left: 0, width: 0.125, top: 0.25, height: 0.5 },
    ]);
    view.rerender(<ViewFootprint look={{ facing: 180, tilt: 10, field: 90 }} label="faces the seam" />);
    expect(view.all(".footprint__piece")).toHaveLength(2);
  });
});

describe("Use it", () => {
  it("offers the next task in whizbang, ready or what it needs, and the same call as code to copy in your app", () => {
    const onSide = vi.fn();
    const view = render(
      <UseIt
        side="whizbang"
        onSide={onSide}
        counts={{ tasks: 14, tools: 34 }}
        suggested={[{ title: "Check this edit", line: "A judge compares it", tone: "volt", href: "#/c" }]}
        others={[{ title: "Find things", code: "segment", line: "Outline every one", needs: "needs words", href: "#/f" }]}
      />,
    );
    expect(view.all(".use-it__row").map((row) => row.textContent)).toEqual(["Check this editA judge compares itready", "Find things segmentOutline every oneneeds words"]);
    expect(view.all(".use-it__chip").map((chip) => chip.textContent)).toEqual(["All", "Tasks 14", "Tools 34"]);
    click(view.all(".segmented__one")[1]!);
    expect(onSide).toHaveBeenCalledWith("app");
    const onCopy = vi.fn();
    view.rerender(<UseIt side="app" language="Python" reach="HTTP server" code={HOSTILE} needs="Needs whizbang serve --http" guide="#/guide" onCopy={onCopy} />);
    expectShownAsText(view);
    expect(view.get("[role=tab][aria-selected=true]").textContent).toBe("Python");
    expect(view.get(".use-it__guide").getAttribute("href")).toBe("#/guide");
    click(view.get(".button--main"));
    expect(onCopy).toHaveBeenCalled();
  });
});

describe("the gallery's section 8", () => {
  it("draws every kept component, each control named", () => {
    const view = render(<KeptSections />);
    expect(view.all(".gallery__part")).toHaveLength(15);
    expect(view.all(".mask-view")).toHaveLength(8);
    for (const control of view.all("button, a, input, select")) {
      const name = control.getAttribute("aria-label") ?? control.closest("label")?.textContent?.trim() ?? control.textContent?.trim() ?? "";
      expect(name.length, control.outerHTML).toBeGreaterThan(0);
    }
  });
});
