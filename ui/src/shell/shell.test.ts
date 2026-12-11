// The shell's rules (plan mU, task B1c): the keys, the panels (their widths, the rails under
// 1360 px, what is remembered) and the page registry. "the keys" carries every assertion of
// ui/src/shell.test.ts's group of that name.
import { describe, expect, it } from "vitest";
import { gather, linksOf, pageFor, type PageEntry } from "../pages/route-registry";
import { actionOf, isEditing } from "./keys";
import { dragTo, RAIL, RAILS_BELOW, recall, remember, resetOf, RULES, SCROLL_BELOW, shown, startOf, toggled } from "./panels";
import { parseRoute } from "./routes";

describe("the keys", () => {
  const key = (k: string, extra: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({
    key: k,
    metaKey: true,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...extra,
  });
  it("maps ⌘K, ⌘↵, ⌘S, ⌘0 and ⌘1 to ⌘9, and Control the same", () => {
    expect(actionOf(key("k"))).toEqual({ kind: "search" });
    expect(actionOf(key("K"))).toEqual({ kind: "search" });
    expect(actionOf(key("Enter"))).toEqual({ kind: "run" });
    expect(actionOf(key("s"))).toEqual({ kind: "save" });
    expect(actionOf(key("0"))).toEqual({ kind: "home" });
    expect(actionOf(key("1"))).toEqual({ kind: "kit", index: 0 });
    expect(actionOf(key("9"))).toEqual({ kind: "kit", index: 8 });
    expect(actionOf(key("k", { metaKey: false, ctrlKey: true }))).toEqual({ kind: "search" });
  });
  it("leaves other keys to the page", () => {
    expect(actionOf(key("k", { metaKey: false }))).toBeNull();
    expect(actionOf(key("k", { altKey: true }))).toBeNull();
    expect(actionOf(key("k", { shiftKey: true }))).toBeNull();
    expect(actionOf(key("x"))).toBeNull();
  });
  it("toggles the left panel with [, the right with ] and both with ⌘\\, but not while typing", () => {
    const bare = (k: string) => key(k, { metaKey: false });
    expect(actionOf(bare("["))).toEqual({ kind: "panel", which: "left" });
    expect(actionOf(bare("]"))).toEqual({ kind: "panel", which: "right" });
    expect(actionOf(key("\\"))).toEqual({ kind: "panel", which: "both" });
    expect(actionOf(bare("["), true)).toBeNull();
    expect(actionOf(bare("]"), true)).toBeNull();
    expect(actionOf(key("[", { metaKey: false, altKey: true }))).toBeNull();
    expect(isEditing({ tagName: "INPUT", isContentEditable: false } as unknown as EventTarget)).toBe(true);
    expect(isEditing({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget)).toBe(true);
    expect(isEditing({ tagName: "BUTTON", isContentEditable: false } as unknown as EventTarget)).toBe(false);
    expect(isEditing(null)).toBe(false);
  });
});

describe("the panels", () => {
  it("open at the frames' widths at 1360 px and up, and start as rails at 1359", () => {
    expect([RAILS_BELOW, SCROLL_BELOW, RAIL]).toEqual([1360, 1280, 44]);
    expect(startOf("left", 1360)).toEqual({ open: true, width: 380 });
    expect(startOf("right", 1360)).toEqual({ open: true, width: 320 });
    expect(startOf("left", 1359)).toEqual({ open: false, width: 380 });
    expect(startOf("right", 1359)).toEqual({ open: false, width: 320 });
    expect(shown(startOf("left", 1359))).toBe(44);
    expect(shown(startOf("left", 1440))).toBe(380);
    // The three columns at 1440: 380, 740 and 320, as frame 04 draws them.
    expect(1440 - shown(startOf("left", 1440)) - shown(startOf("right", 1440))).toBe(740);
  });
  it("start as remembered, a remembered width held to its bounds, but as rails under 1360", () => {
    expect(startOf("left", 1440, { open: false, width: 420 })).toEqual({ open: false, width: 420 });
    expect(startOf("left", 1440, { open: true, width: 9000 })).toEqual({ open: true, width: RULES.left.most });
    expect(startOf("right", 1300, { open: true, width: 300 })).toEqual({ open: false, width: 300 });
  });
  it("drag to a width, stop at the most, snap to the rail under the least, and reset on a double-click", () => {
    const panel = { open: true, width: 380 };
    expect(dragTo("left", panel, 452.4)).toEqual({ open: true, width: 452 });
    expect(dragTo("left", panel, 900)).toEqual({ open: true, width: 560 });
    expect(dragTo("left", panel, 299)).toEqual({ open: false, width: 380 });
    expect(dragTo("right", panel, 259)).toEqual({ open: false, width: 380 });
    expect(dragTo("right", panel, 260)).toEqual({ open: true, width: 260 });
    expect(resetOf("right")).toEqual({ open: true, width: 320 });
    expect(toggled({ open: true, width: 400 })).toEqual({ open: false, width: 400 });
  });
  it("are remembered in the browser, and start as the frames draw them when storage is empty, garbled or refused", () => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    remember(storage, { left: { open: false, width: 400 }, right: { open: true, width: 300 } });
    expect(recall(storage)).toEqual({ left: { open: false, width: 400 }, right: { open: true, width: 300 } });
    kept.set("whizbang.panels", "{not json");
    expect(recall(storage)).toEqual({});
    kept.set("whizbang.panels", JSON.stringify({ left: { open: "yes", width: 1 } }));
    expect(recall(storage)).toEqual({});
    const refusing = {
      getItem: () => {
        throw new Error("refused");
      },
      setItem: () => {
        throw new Error("refused");
      },
    };
    expect(recall(refusing)).toEqual({});
    expect(() => remember(refusing, { left: resetOf("left"), right: resetOf("right") })).not.toThrow();
    expect(recall(null)).toEqual({});
  });
});

describe("the page registry", () => {
  const page = (name: string, takes: string, link?: PageEntry["link"]): PageEntry => ({ name, takes: (route) => route.name === takes, link, view: () => ({ main: name }) });
  it("gathers each folder's page, in the order of their paths, and finds the page a route takes", () => {
    const pages = gather({ "./models/route.ts": { page: page("models", "models") }, "./history/route.ts": { page: page("history", "history") } });
    expect(pages.map((one) => one.name)).toEqual(["history", "models"]);
    expect(pageFor(pages, parseRoute("#/models"))?.name).toBe("models");
    expect(pageFor(pages, parseRoute("#/nowhere"))).toBeUndefined();
  });
  it("refuses a route file with no page and two pages of one name", () => {
    expect(() => gather({ "./a/route.ts": {} })).toThrow("./a/route.ts exports no page");
    expect(() => gather({ "./a/route.ts": { page: page("a", "home") }, "./b/route.ts": { page: page("a", "home") } })).toThrow("two pages are named a");
  });
  it("puts each page's link in its place of the top bar, in order", () => {
    const pages = [
      page("models", "models", { label: "Models", href: "#/models", place: "menu", order: 1 }),
      page("bundles", "bundles", { label: "Bundles", href: "#/bundles", place: "menu", order: 2 }),
      page("history", "history", { label: "History", href: "#/history", place: "bar", order: 1 }),
      page("home", "home"),
    ];
    expect(linksOf([...pages].reverse(), "menu")).toEqual([
      { label: "Models", href: "#/models" },
      { label: "Bundles", href: "#/bundles" },
    ]);
    expect(linksOf(pages, "bar")).toEqual([{ label: "History", href: "#/history" }]);
  });
});
