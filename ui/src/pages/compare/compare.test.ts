// Saved · a comparison (plan mU, task B9b; frame D3.7): a comparison is addressed by its baseline
// and its attempt; what differs is grouped as the frame groups it, the same rows put back by
// Show all; and the pin is kept to the address's baseline, so a reload finds it.
import { beforeEach, describe, expect, it } from "vitest";
import { PIN_KEY, readPin, savePin, type Compared } from "../../api/compare";
import { parseRoute } from "../../shell/routes";
import { compareHref, differing, endedWords, groupsOf, keepPin, pictureOf, pinOffers, shownGroups, swapped } from "./compare";

const PICTURE = `sha256:${"ab".repeat(32)}`;
const MADE_A = `sha256:${"cd".repeat(32)}`;
const MADE_B = `sha256:${"ef".repeat(32)}`;

const COMPARED: Compared = {
  action: "remove_prompt",
  baseline: {
    run: "run-a",
    action: "remove_prompt",
    title: "Remove what you name",
    outcome: "completed",
    start_ms: 1_000,
    time_ms: 67_900,
    inputs: [{ port: "image", type: "image", id: PICTURE }],
    outputs: [{ port: "image", type: "image", id: MADE_A }],
    cost: { total: 0.04 },
  },
  attempt: {
    run: "run-b",
    action: "remove_prompt",
    title: "Remove what you name",
    outcome: "completed",
    verdict: { word: "unsure", why: "sure it's gone, fairly sure of the rest" },
    start_ms: 2_000,
    time_ms: 60_200,
    inputs: [{ port: "image", type: "image", id: PICTURE }],
    outputs: [{ port: "image", type: "image", id: MADE_B }],
    cost: { total: 0.043 },
  },
  rows: [
    { section: "asked", name: "prompt", baseline: "the hose", attempt: "the garden hose", differs: true },
    { section: "settings", name: "attempts", baseline: "3", attempt: "3", differs: false },
    { section: "resolved", name: "fill", baseline: "bria · fill-1", attempt: "bria · fill-1", differs: false },
    { section: "inputs", name: "image", baseline: PICTURE, attempt: PICTURE, differs: false },
    { section: "outputs", name: "image", baseline: MADE_A, attempt: MADE_B, differs: true },
  ],
};

class Memory {
  kept = new Map<string, string>();
  getItem(key: string) {
    return this.kept.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.kept.set(key, value);
  }
}

describe("a comparison of two saved runs", () => {
  let store: Memory;
  beforeEach(() => {
    store = new Memory();
  });

  it("is addressed by its baseline and its attempt, and Swap puts the attempt first", () => {
    expect(compareHref("run-a", "run-b")).toBe("#/compare/run-a/run-b");
    expect(parseRoute(compareHref("run-a", "run-b"))).toEqual({ name: "compare", baseline: "run-a", attempt: "run-b" });
    expect(parseRoute(compareHref("run-a"))).toEqual({ name: "compare", baseline: "run-a" });
    expect(swapped(COMPARED)).toBe("#/compare/run-b/run-a");
  });

  it("says what differs, grouped as asked, resolved, and inputs and outcome, and Show all puts back what is the same", () => {
    const groups = groupsOf(COMPARED);
    expect(groups.map((group) => group.title)).toEqual(["Asked", "Resolved", "Inputs and outcome"]);
    const shown = shownGroups(groups, false);
    expect(shown.map((group) => [group.title, group.lines.map((one) => one.name)])).toEqual([
      ["Asked", ["prompt"]],
      ["Inputs and outcome", ["image", "outcome", "time", "cost, whole run"]],
    ]);
    const outcome = shown[1]!.lines;
    expect(outcome.find((one) => one.name === "outcome")).toMatchObject({ baseline: "done", attempt: "not sure", differs: true });
    expect(outcome.find((one) => one.name === "time")).toMatchObject({ baseline: "1 m 07 s", attempt: "1 m 00 s" });
    expect(outcome.find((one) => one.name === "cost, whole run")).toMatchObject({ baseline: "$0.040", attempt: "$0.043" });
    // An identity is shortened for the eye, never compared shortened.
    expect(outcome[0]!.baseline).toMatch(/^sha256:.*…/);
    expect(differing(groups)).toBe(5);
    const all = shownGroups(groups, true);
    expect(all.flatMap((group) => group.lines).filter((one) => !one.differs).map((one) => one.name)).toEqual(["attempts", "fill", "image"]);
    expect(endedWords({ ...COMPARED.baseline, verdict: { word: "pass", why: "" } })).toBe("held");
    expect(pictureOf(COMPARED.attempt)).toBe(MADE_B);
    expect(pictureOf({ ...COMPARED.attempt, outputs: [] })).toBe(PICTURE);
  });

  it("keeps the pin to the address's baseline, and offers Compare only for another run of the pinned task", () => {
    expect(readPin(store)).toBeNull();
    keepPin(store, "run-a", "remove_prompt");
    expect(JSON.parse(store.getItem(PIN_KEY)!)).toEqual({ run: "run-a", action: "remove_prompt" });
    expect(readPin(store)).toEqual({ run: "run-a", action: "remove_prompt" });
    const pin = readPin(store);
    expect(pinOffers(pin, "run-b", "remove_prompt")).toEqual({ pin: true, compare: "#/compare/run-a/run-b" });
    expect(pinOffers(pin, "run-a", "remove_prompt")).toEqual({ pin: false, compare: null });
    expect(pinOffers(pin, "run-c", "fill")).toEqual({ pin: true, compare: null });
    savePin(store, null);
    expect(readPin(store)).toBeNull();
    // Storage that refuses keeps nothing and throws nothing; the address still holds the pin.
    const refusing = { getItem: () => "{not json", setItem: () => { throw new Error("full"); } };
    expect(() => keepPin(refusing, "run-a", "remove_prompt")).not.toThrow();
    expect(readPin(refusing)).toBeNull();
  });
});
