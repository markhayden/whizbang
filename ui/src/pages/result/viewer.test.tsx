// @vitest-environment happy-dom
// The result viewer (plan mU, task B4a; frame 05a): fit by the picture's own shape, the zoom
// stepped and stated with the picture's size, the compare modes in one switcher at one zoom,
// and a picture that cannot be had said so; the canvas a place is drawn on, its pointer in
// the picture's pixels; and a result's facts and list, every word a run gave shown as text.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Client } from "../../api/client";
import type { RunRecordView } from "../../api/resume";
import { Stage } from "../task/inputs/Stage";
import { click, expectShownAsText, HOSTILE, input, render, type Rendered } from "../../test/render";
import { ResultFacts } from "./Result";
import { Viewer } from "./Viewer";
import { differenceOf, drawnSize, fitZoom, stepZoom, swipeClip, viewsOf, type Shows } from "./views";

const id = (hex: string) => `sha256:${hex.repeat(64).slice(0, 64)}`;
const BEFORE = id("a");
const AFTER = id("b");

/** A client whose pictures are their paths, and a size for each. */
function pictures(failing: string[] = []) {
  const blobUrl = vi.fn((path: string) => (failing.some((one) => path.includes(one)) ? Promise.reject(new Error("the host is busy")) : Promise.resolve(`blob:${path}`)));
  return { blobUrl } as unknown as Client;
}
const settle = async () => {
  for (let i = 0; i < 4; i += 1) await new Promise((done) => setTimeout(done, 0));
};
const shown: Rendered[] = [];
afterEach(() => {
  for (const view of shown.splice(0)) view.unmount();
});
function viewer(shows: Shows, size: [number, number], more: Partial<Parameters<typeof Viewer>[0]> = {}) {
  const view = render(<Viewer client={pictures()} shows={shows} room={{ width: 790, height: 600 }} decode={() => Promise.resolve({ width: size[0], height: size[1] })} {...more} />);
  shown.push(view);
  return view;
}
const picture: Shows = { before: BEFORE, after: AFTER, mask: null, maskBefore: null, kind: "picture" };
const px = (element: HTMLElement) => [parseInt(element.style.width, 10), parseInt(element.style.height, 10)];

describe("the zoom", () => {
  it("fits by the picture's shape inside the room, two side by side at one zoom, a small one at most four times (O1-34, 61)", () => {
    const zoom = fitZoom(2400, 1792, { width: 790, height: 600 }, 2);
    expect(2 * Math.floor(2400 * zoom) + 2).toBeLessThanOrEqual(790);
    expect(Math.floor(1792 * zoom)).toBeLessThanOrEqual(600);
    expect(Math.floor(1792 * fitZoom(2400, 1792, { width: 4000, height: 300 }, 2))).toBeLessThanOrEqual(300);
    expect(fitZoom(16, 16, { width: 4000, height: 4000 })).toBe(4);
    // A tall picture is as tall as the room and keeps its width in proportion.
    const tall = drawnSize(536, 1920, fitZoom(536, 1920, { width: 790, height: 600 }));
    expect(tall.height).toBe(600);
    expect(Math.abs(tall.width / tall.height - 536 / 1920)).toBeLessThan(0.01);
  });

  it("steps in and out by twos, held to a quarter and four times", () => {
    expect([stepZoom(1, 1), stepZoom(1, -1), stepZoom(4, 1), stepZoom(0.25, -1), stepZoom(0.63, 1), stepZoom(0.63, -1)]).toEqual([2, 0.5, 4, 0.25, 1, 0.5]);
  });

  it("draws the picture at fit with its size stated, zooms by a step and to 1:1, and back to fit; enlarged, its pixels stay hard", async () => {
    const view = viewer({ ...picture, after: null }, [536, 1920]);
    await settle();
    const figure = view.get<HTMLElement>(".viewer__figure");
    const [width, height] = px(figure);
    expect(height).toBe(600);
    expect(Math.abs(width! / height! - 536 / 1920)).toBeLessThan(0.01);
    expect(view.get(".zoom__size").textContent).toBe("536 × 1920 · 31%");
    expect(view.get(".zoom [aria-pressed=true]").textContent).toBe("fit");
    click(view.get("[aria-label='Zoom in']"));
    expect(view.get(".zoom__size").textContent).toBe("536 × 1920 · 50%");
    expect(px(view.get(".viewer__figure"))).toEqual([268, 960]);
    click(view.all(".zoom__button").find((one) => one.textContent === "1:1")!);
    expect(px(view.get(".viewer__figure"))).toEqual([536, 1920]);
    click(view.get("[aria-label='Zoom in']"));
    expect(view.get(".viewer__figure").classList.contains("viewer__figure--hard")).toBe(true);
    click(view.all(".zoom__button").find((one) => one.textContent === "fit")!);
    expect(px(view.get(".viewer__figure"))).toEqual([width, height]);
  });
});

describe("the compare modes", () => {
  it("computes the difference of two pictures, opaque and amplified", () => {
    const a = new Uint8ClampedArray([10, 20, 30, 255, 0, 0, 0, 255]);
    const b = new Uint8ClampedArray([12, 20, 25, 128, 200, 0, 0, 255]);
    expect(Array.from(differenceOf(a, b))).toEqual([8, 0, 20, 255, 255, 0, 0, 255]);
    expect(swipeClip(20)).toBe("inset(0 80% 0 0)");
  });

  it("offers a result's views in one switcher, opening a picture on Swipe, a mask on Changes or Mask, a place on itself", () => {
    expect(viewsOf(picture)).toEqual({ views: ["before", "after", "compare"], first: "compare" });
    expect(viewsOf({ ...picture, mask: AFTER })).toEqual({ views: ["before", "after", "compare", "mask"], first: "compare" });
    expect(viewsOf({ before: BEFORE, after: null, mask: AFTER, maskBefore: BEFORE, kind: "mask" })).toEqual({ views: ["before", "after", "changes", "only"], first: "changes" });
    expect(viewsOf({ before: BEFORE, after: null, mask: AFTER, maskBefore: null, kind: "found" })).toEqual({ views: ["picture", "mask", "only"], first: "mask" });
    expect(viewsOf({ before: BEFORE, after: null, mask: null, maskBefore: null, kind: "place" })).toEqual({ views: ["place"], first: "place" });
  });

  it("shows swipe, side by side and difference, picked from Swipe's menu, each at one zoom", async () => {
    const view = viewer(picture, [64, 32]);
    await settle();
    expect(view.all(".views__view").map((one) => [one.textContent, one.getAttribute("aria-pressed")])).toEqual([
      ["Before", "false"],
      ["After", "false"],
      ["Swipe ▾", "true"],
    ]);
    // Swipe: the result under the source, cut where the handle is.
    expect(view.all(".viewer__swipe img").map((one) => one.getAttribute("alt"))).toEqual(["After", "Before"]);
    expect(view.get<HTMLElement>(".viewer__top").style.clipPath).toBe("inset(0 50% 0 0)");
    input(view.get<HTMLInputElement>(".viewer__slider"), "20");
    expect(view.get<HTMLElement>(".viewer__top").style.clipPath).toBe("inset(0 80% 0 0)");
    click(view.all(".zoom__button").find((one) => one.textContent === "1:1")!);
    click(view.get("[aria-label='Zoom in']"));
    expect(px(view.get(".viewer__figure"))).toEqual([128, 64]);
    const pick = (name: string) => {
      click(view.all(".views__view")[2]!);
      click(view.all("[role=menuitemradio]").find((one) => one.textContent === name)!);
    };
    pick("Side by side");
    expect(view.all(".views__view")[2]!.textContent).toBe("Side by side ▾");
    const side = view.all<HTMLElement>(".viewer__side .viewer__figure");
    expect(side.map(px)).toEqual([
      [128, 64],
      [128, 64],
    ]);
    expect(view.all(".viewer__badge").map((one) => one.textContent)).toEqual(["BEFORE", "AFTER"]);
    pick("Difference");
    expect(view.get("canvas").getAttribute("width")).toBe("64");
    expect(px(view.get(".viewer__figure"))).toEqual([128, 64]);
    // At fit, side by side halves the room between the two, at one zoom.
    click(view.all(".zoom__button").find((one) => one.textContent === "fit")!);
    pick("Side by side");
    const fit = view.all<HTMLElement>(".viewer__side .viewer__figure").map(px);
    expect(fit[0]).toEqual(fit[1]);
    expect(fit[0]![0]! * 2).toBeLessThanOrEqual(790);
  });

  it("says a picture couldn't be shown when it couldn't be had, never Loading for ever", async () => {
    const view = render(<Viewer client={pictures([AFTER])} shows={picture} room={{ width: 790, height: 600 }} decode={() => Promise.resolve({ width: 8, height: 8 })} />);
    shown.push(view);
    await settle();
    click(view.all(".views__view").find((one) => one.textContent === "After")!);
    expect(view.get("[role=alert]").textContent).toBe("This picture couldn't be shown: the host is busy");
    const undecoded = render(<Viewer client={pictures()} shows={{ ...picture, after: null }} room={{ width: 790, height: 600 }} decode={() => Promise.reject(new Error("it is not a picture this browser reads"))} />);
    shown.push(undecoded);
    await settle();
    expect(undecoded.get("[role=alert]").textContent).toBe("This picture couldn't be shown: it is not a picture this browser reads");
  });

  it("draws a place on the picture, the outline with its size and a stroke as its path, its key saying the picture is unchanged", async () => {
    const view = viewer({ before: BEFORE, after: null, mask: null, maskBefore: null, kind: "place" }, [1024, 1024], { place: { kind: "box", left: 292, top: 518, right: 364, bottom: 602 }, layerKey: ["place"] });
    await settle();
    const outline = view.get<HTMLElement>(".viewer__place");
    expect([outline.style.left, outline.style.top, outline.style.width]).toEqual(["28.515625%", "50.5859375%", "7.03125%"]);
    expect(outline.querySelector(".place-outline__size")!.textContent).toBe("72 × 84");
    expect(view.get(".layer-key").textContent).toBe("The place · the picture is unchanged");
    click(view.get(".layer-key__item"));
    expect(view.all(".viewer__place")).toHaveLength(0);
    view.rerender(<Viewer client={pictures()} shows={{ before: BEFORE, after: null, mask: null, maskBefore: null, kind: "place" }} room={{ width: 790, height: 600 }} decode={() => Promise.resolve({ width: 100, height: 100 })} place={{ kind: "stroke", points: [[0, 0], [10, 10], [20, 5]], radius: 3 }} layerKey={["place"]} />);
    await settle();
    click(view.get(".layer-key__item"));
    expect(view.get(".viewer__place-path").getAttribute("points")).toBe("0,0 10,10 20,5");
    expect(view.get(".viewer__place-shape").getAttribute("viewBox")).toBe("0 0 100 100");
    expect(view.get(".viewer__place-band").getAttribute("stroke-width")).toBe("6");
  });
});

describe("masks on the viewer", () => {
  const layers = (width = 8, height = 8) => () => Promise.resolve({ width, height, mask: "blob:mask", edge: "blob:edge", grey: "blob:grey", layers: {}, bounds: null, made: [] });

  it("draws the painted area over the pictures only once its key is on", async () => {
    const view = viewer({ ...picture, mask: id("c") }, [64, 32], { layerKey: ["painted"], drawMask: layers(64, 32) });
    await settle();
    expect(view.get(".layer-key__item").getAttribute("aria-pressed")).toBe("false");
    expect(view.all(".viewer__veil")).toHaveLength(0);
    click(view.get(".layer-key__item"));
    await settle();
    expect(view.get(".layer-key__item").getAttribute("aria-pressed")).toBe("true");
    expect(view.all(".viewer__swipe .viewer__veil")).toHaveLength(1);
    click(view.get(".layer-key__item"));
    expect(view.all(".viewer__veil")).toHaveLength(0);
  });

  it("draws a mask with no picture under it alone, at its own size, never Loading for ever (O1-31)", async () => {
    const view = viewer({ before: null, after: null, mask: id("c"), maskBefore: null, kind: "mask" }, [1, 1], { drawMask: layers(80, 40) });
    await settle();
    expect(view.all(".views__view").map((one) => one.textContent)).toEqual(["Mask", "Mask only"]);
    const alone = view.get<HTMLElement>(".viewer__figure--alone");
    expect(px(alone)).toEqual([320, 160]);
    expect(alone.querySelectorAll(".viewer__veil, [data-layer=edge]")).toHaveLength(2);
    expect(view.text()).not.toContain("Loading");
    expect(view.get(".zoom__size").textContent).toBe("80 × 40 · 400%");
    // One the host cannot give says so.
    const lost = viewer({ before: null, after: null, mask: id("c"), maskBefore: null, kind: "mask" }, [1, 1], { drawMask: () => Promise.reject(new Error("the host is busy")) });
    await settle();
    expect(lost.get("[role=alert]").textContent).toBe("The mask couldn't be drawn: the host is busy");
  });
});

describe("the canvas a place is drawn on", () => {
  const stage = (onMark = vi.fn(), tools: Array<"box" | "point"> | null = ["box"]) => {
    const view = render(<Stage src="/p.png" name="p" width={400} height={200} {...(tools ? { draw: { tools, marks: [], width: 2, onMark } } : {})} />);
    shown.push(view);
    const layer = view.get<HTMLElement>(".task-stage__marks");
    layer.getBoundingClientRect = () => ({ left: 10, top: 20, width: 200, height: 100, right: 210, bottom: 120, x: 10, y: 20, toJSON: () => ({}) });
    const fire = (type: string, x: number, y: number) => layer.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true }));
    return { view, fire, onMark };
  };

  it("maps a pointer to the picture's pixels and takes a drawn box with the box tool, and nothing without a tool", async () => {
    const { view, fire, onMark } = stage();
    fire("pointerdown", 30, 40);
    fire("pointermove", 110, 70);
    await settle();
    expect(view.all(".place-outline")).toHaveLength(1);
    fire("pointerup", 110, 70);
    // A pointer 100 screen pixels across a picture drawn at half its size is 200 of its pixels.
    expect(onMark).toHaveBeenCalledWith("box", { kind: "box", x: 40, y: 40, w: 160, h: 60 });
    const none = stage(vi.fn(), null);
    none.fire("pointerdown", 30, 40);
    none.fire("pointerup", 110, 70);
    expect(none.onMark).not.toHaveBeenCalled();
  });

  it("takes a point with a click", () => {
    const { fire, onMark } = stage(vi.fn(), ["point"]);
    fire("pointerdown", 110, 70);
    fire("pointerup", 110, 70);
    expect(onMark).toHaveBeenCalledWith("point", { kind: "point", x: 200, y: 100 });
    // Drawn, the point is over the picture where it was clicked.
    const drawn = render(<Stage src="/p.png" name="p" width={400} height={200} draw={{ tools: ["point"], marks: [{ kind: "point", x: 200, y: 100 }], width: 2, onMark }} />);
    shown.push(drawn);
    expect([drawn.get<HTMLElement>(".task-stage__point").style.left, drawn.get<HTMLElement>(".task-stage__point").style.top]).toEqual(["50%", "50%"]);
  });
});

describe("a result's facts and list", () => {
  it("shows each fact and each class found or missing as text, the one shown pressed", async () => {
    const record: RunRecordView = {
      run: "r-9",
      action: "labels",
      outcome: "completed",
      arguments: [{ name: "classes", value: `${HOSTILE}\\nwater` }],
      inputs: [],
      outputs: [{ port: "mask", type: "mask", id: AFTER, share: 0.2 }],
      labels: { known: [{ name: HOSTILE, pixels: 20, score: 0.9 }, { name: "water", pixels: 0, score: null }], unknown: [{ name: `${HOSTILE}!`, closest: [HOSTILE] }], unknown_left_out: 0 },
    };
    const view = render(
      <dl>
        <ResultFacts client={pictures()} record={record} />
      </dl>,
    );
    shown.push(view);
    await settle();
    expectShownAsText(view);
    expect(view.all(".result-found__row").map((one) => [one.textContent, one.getAttribute("aria-pressed")])).toEqual([[`${HOSTILE}90% sure · 20.0%`, "true"]]);
    expect(view.all(".result-found__missing").map((one) => one.textContent)).toEqual(["waternot found", `${HOSTILE}!not known · ${HOSTILE}`]);
    expect(view.all(".run-side__weak").map((one) => one.textContent)).toEqual(["water", `${HOSTILE}!`]);
  });
});
