// @vitest-environment happy-dom
// Search (plan mU, task B6; frame D6.1; O1-10, P-E): the tools first, then the tasks, the
// examples and the pictures, each its own lane; and the palette that moves through them.
// Carried from ui/src/components/navigation.test.tsx, "SearchPalette", in meaning: every word
// matched without case, filtered as it is typed, picked with Enter, shut with Escape, nothing
// matching said, and text shown as text.
import { h, type VNode } from "preact";
import { act } from "preact/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Client } from "../../api/client";
import { DRAFTS_KEY, saveDraft, localStore } from "../../api/drafts";
import type { Example } from "../../api/examples";
import type { LibraryPicture } from "../../api/library";
import type { Hello } from "../../api/types";
import { click, expectShownAsText, HOSTILE, input, render } from "../../test/render";
import { find, matches, wordsOf } from "./found";
import { Search } from "./Search";

const PICKED = `sha256:${"cd".repeat(32)}`;

const HELLO: Hello = {
  version: "0.1.0",
  kits: [
    {
      id: "rascal",
      name: "Rascal",
      tasks: [
        { name: "remove_at", title: "Remove at a place", kind: "recipe", purpose: "box it; it's painted out and filled in" },
        { name: "spot", title: "Repair a spot", kind: "recipe", purpose: "touch up a small smear or stain" },
      ],
    },
    { id: "squint", name: "Squint", tasks: [{ name: "check", title: "Check an edit", kind: "loop" }] },
  ],
  tools: [
    { name: "fill", title: "fill", kind: "primitive", purpose: "Paints over the masked area" },
    { name: "plug", title: "plug", kind: "primitive", purpose: "Fills small holes inside the mask" },
    { name: "grow", title: "grow", kind: "primitive", purpose: "Grows a mask to its edges" },
  ],
};

const EXAMPLES: Example[] = [
  { id: "e1", name: "plug · holes", notes: "", task: "plug", title: "an example of plug", kit: "rascal", known: true, run: "r1", at_ms: 1 },
  { id: "e2", name: "gone · fill", notes: "", task: "gone", known: false, run: "r2", at_ms: 1 },
];

const PICTURES: LibraryPicture[] = [
  { id: PICKED, name: "picked.png", runs: 1, imported: false },
  { id: `sha256:${"ef".repeat(32)}`, name: HOSTILE, runs: 0, imported: true },
];

const SEARCHED = { hello: HELLO, examples: EXAMPLES, pictures: PICTURES };

beforeEach(() => localStorage.clear());

describe("what search finds", () => {
  it("matches every word without case, in any of a row's words", () => {
    expect(wordsOf("  Fill  THE ")).toEqual(["fill", "the"]);
    expect(matches(["Repair a spot", "Rascal"], wordsOf("spot RASCAL"))).toBe(true);
    expect(matches(["Repair a spot", "Rascal"], wordsOf("spot squint"))).toBe(false);
    expect(matches(["anything"], [])).toBe(true);
  });

  it("puts the tools first, then the tasks, the examples and the pictures, each its own lane, counted", () => {
    const found = find(SEARCHED, "fill");
    expect(found.lanes.map((lane) => [lane.lane, lane.count])).toEqual([
      ["tools", 2],
      ["tasks", 1],
      ["examples", 0],
      ["pictures", 0],
    ]);
    expect(found.rows.map((row) => [row.lane, row.tag, row.title, row.href])).toEqual([
      ["tools", "fill", "Paints over the masked area", "#/record/fill"],
      ["tools", "plug", "Fills small holes inside the mask", "#/record/plug"],
      ["tasks", "Rascal", "Remove at a place", "#/k/rascal/remove_at"],
    ]);
    expect(found.rows[2]!.tone).toBe("copper");
    // An example of a task this build no longer has is not offered; a picture opens Home with it picked.
    expect(find(SEARCHED, "plug holes").lanes.find((lane) => lane.lane === "examples")!.rows.map((row) => row.example?.id)).toEqual(["e1"]);
    expect(find(SEARCHED, "gone").rows).toEqual([]);
    expect(find(SEARCHED, "PICKED").rows.map((row) => row.href)).toEqual([`#/?picture=${PICKED}`]);
  });

  it("lists every row of each lane with no words, at most a lane's share of each", () => {
    const found = find(SEARCHED, "");
    expect(found.lanes.map((lane) => lane.count)).toEqual([3, 3, 1, 2]);
    expect(find(SEARCHED, "", 1).rows.map((row) => row.lane)).toEqual(["tools", "tasks", "examples", "pictures"]);
  });
});

describe("the search palette", () => {
  const client = (open = vi.fn(() => Promise.resolve({ task: "plug", kit: "rascal", title: "plug", values: { image: PICKED }, example: { id: "e1", name: "plug · holes", notes: "", run: "r1" }, fell_back: [] }))) =>
    ({
      request: vi.fn((method: string, path: string) => {
        if (path === "/api/examples") return Promise.resolve({ examples: EXAMPLES });
        if (path.startsWith("/api/library?")) return Promise.resolve({ pictures: PICTURES, more: false, counts: { all: 2 } });
        if (method === "POST") return open();
        return Promise.reject(new Error(path));
      }),
    }) as unknown as Client;
  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  const key = (target: Element, name: string) =>
    act(() => {
      target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));
    });

  it("filters as it is typed, moves with the arrows, opens with Enter and shuts with Escape", async () => {
    const go = vi.fn();
    const onClose = vi.fn();
    const view = render(h(Search, { hello: HELLO, client: client(), go, onClose }) as VNode);
    await settle();
    const field = view.get<HTMLInputElement>("input");
    expect(document.activeElement).toBe(field);
    expectShownAsText(view);
    expect(view.all("[role=group]").map((one) => one.getAttribute("aria-label"))).toEqual(["Tools · 3", "Tasks · 3", "Examples · 1", "Pictures · 2"]);
    input(field, "fill");
    expect(view.all("[role=option]").map((one) => one.textContent)).toEqual(["fillPaints over the masked area↵", "plugFills small holes inside the mask", "RascalRemove at a place · box it; it's painted out and filled in"]);
    expect(view.get(".search-lane--pictures").textContent).toContain('No picture\'s name has "fill" in it');
    key(field, "ArrowDown");
    key(field, "ArrowDown");
    expect(view.get("[aria-selected=true]").textContent).toContain("Remove at a place");
    expect(field.getAttribute("aria-activedescendant")).toBe(view.get("[aria-selected=true]").id);
    key(field, "Enter");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenLastCalledWith("#/k/rascal/remove_at");
    input(field, "nothing like it");
    expect(view.all("[role=option]")).toHaveLength(0);
    expect(view.get(".search-lane--tools").textContent).toContain('No tool has "nothing like it" in it');
    key(field, "Escape");
    expect(onClose).toHaveBeenCalledTimes(2);
    click(view.get(".search-scrim"));
    expect(onClose).toHaveBeenCalledTimes(3);
    view.unmount();
  });

  it("opens a picture on Home, and an example as a draft, asking first when its task has a draft not yet run", async () => {
    const go = vi.fn();
    const onClose = vi.fn();
    const view = render(h(Search, { hello: HELLO, client: client(), go, onClose }) as VNode);
    await settle();
    const field = view.get<HTMLInputElement>("input");
    input(field, "picked");
    click(view.get("[role=option]"));
    expect(go).toHaveBeenLastCalledWith(`#/?picture=${PICKED}`);
    saveDraft(localStore(), { kit: "rascal", task: "plug", values: {}, pictures: {}, at: 1 });
    input(field, "holes");
    click(view.get(".search-lane--examples [role=option]"));
    expect(view.get(".search-palette__ask").textContent).toContain("You have an unrun an example of plug draft");
    click(view.get(".search-palette__button--main"));
    await settle();
    expect(go).toHaveBeenLastCalledWith("#/k/rascal/plug");
    expect(localStorage.getItem(DRAFTS_KEY)).toContain(PICKED);
    view.unmount();
  });
});
