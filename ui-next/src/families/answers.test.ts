// Each family's answer bar from a fixture record (plan mU, task B4a; frames D1.1–D1.5): the
// sentence, the facts, the main button and what the viewer shows, every number from the
// record or the place, as the plan's settled table names them.
import { describe, expect, it } from "vitest";
import type { Artifact, RunRecordView } from "../api/resume";
import { answerOf, editMain, plainShows } from "./answers";
import { familyOf } from "./family";
import { selectDraft } from "./finding/answer";
import { lengthOf, placeOf } from "./places/answer";

const id = (hex: string) => `sha256:${hex.repeat(64).slice(0, 64)}`;
const PICTURE = id("a");
const MASK = id("b");
const MADE = id("c");

function record(action: string, more: Partial<RunRecordView> = {}): RunRecordView {
  return { run: "r-1", action, outcome: "completed", arguments: [], inputs: [], outputs: [], ...more };
}
const mask = (port: string, at: string, share: number | null, on: string | null = PICTURE): Artifact => ({ port, type: "mask", id: at, on, core_px: share === null ? null : Math.round(share * 1000), share });

describe("the families", () => {
  it("names each action's family as the spec's list does", () => {
    expect(["rect", "tighten", "feather", "labels", "render", "remove_checked", "measure", "fan", "cut", "source-fidelity", "echo"].map(familyOf)).toEqual(["places", "making", "shaping", "finding", "painting", "edit", "measuring", "bands", "geometry", "checking", "other"]);
  });
});

describe("each family's answer", () => {
  it("says a place's shape and size from its location, with Use it as its main button and the picture unchanged", () => {
    const rect = record("rect", { inputs: [{ port: "image", type: "image", id: PICTURE }], outputs: [{ port: "location", type: "location", id: MADE }] });
    const boxed = answerOf(rect, { place: placeOf({ kind: "box", left: 292, top: 518, right: 364, bottom: 602 }) })!;
    expect(boxed.said).toBe("A box 72 × 84 px. Use it with any tool that takes a place.");
    expect(boxed.facts).toEqual([
      { label: "Box", value: "292, 518 → 364, 602" },
      { label: "Size", value: "72 × 84 px" },
    ]);
    expect(boxed.main).toEqual({ kind: "use-it", label: "Use it" });
    expect(boxed.shows).toEqual({ before: PICTURE, after: null, mask: null, maskBefore: null, kind: "place" });
    expect(boxed.key).toEqual(["place"]);
    const stroke = answerOf(record("stroke"), { place: placeOf({ kind: "stroke", points: [[0, 0], [300, 400], [300, 440]], radius: 6 }) })!;
    expect(stroke.said).toBe("A stroke 540 px long, 6 px either side. Use it with any tool that takes a place.");
    expect(answerOf(record("line"), { place: placeOf({ kind: "line", points: [[1023, 0], [1023, 511]], width: 4 }) })!.said).toBe("Column 1023, 4 px wide. Use it with any tool that takes a place.");
    // Until the place is read, it says no number.
    expect(answerOf(rect)!.said).toBe("A place on the picture. Use it with any tool that takes a place.");
    expect(placeOf({ kind: "box", left: "1" })).toEqual({ kind: "other" });
    expect(lengthOf([[0, 0], [3, 4]])).toBe(5);
  });

  it("says a shaped mask's share before and after and its setting in words, opens on Changes, and saves the mask", () => {
    const grown = answerOf(record("grow", { arguments: [{ name: "px", value: 12 }, { name: "down_px", value: 24 }], inputs: [mask("mask", MASK, 0.022)], outputs: [mask("mask", MADE, 0.041)] }))!;
    expect(grown.family).toBe("shaping");
    expect(grown.said).toBe("The mask grew from 2.2% to 4.1% of the picture: 12 px all round, and 24 px more below.");
    expect(grown.facts).toEqual([
      { label: "Covers", value: "4.1% of the picture" },
      { label: "Was", value: "2.2% · now 1.9×" },
      { label: "Grew by", value: "12 px all round, and 24 px more below" },
    ]);
    expect(grown.main).toEqual({ kind: "save-mask", label: "Save mask", of: MADE });
    expect(grown.shows).toEqual({ before: PICTURE, after: null, mask: MADE, maskBefore: MASK, kind: "mask" });
    expect(grown.key).toEqual(["before", "added"]);
    const shrunk = answerOf(record("shrink", { arguments: [{ name: "px", value: "6" }], inputs: [mask("mask", MASK, 0.041)], outputs: [mask("mask", MADE, 0.03)] }))!;
    expect(shrunk.said).toBe("The mask shrank from 4.1% to 3.0% of the picture: 6 px.");
    expect(shrunk.key).toEqual(["before", "taken"]);
    expect(answerOf(record("close", { arguments: [{ name: "radius_px", value: 10 }], inputs: [mask("mask", MASK, 0.02)], outputs: [mask("mask", MADE, 0.021)] }))!.said).toBe("Closed gaps up to 10 px: the mask went from 2.0% to 2.1% of the picture.");
    expect(answerOf(record("plug", { arguments: [{ name: "max_share", value: 0.5 }], inputs: [mask("mask", MASK, 0.02)], outputs: [mask("mask", MADE, 0.021)] }))!.said).toBe("Filled holes up to 50% of the shape: the mask went from 2.0% to 2.1% of the picture.");
    expect(answerOf(record("feather", { arguments: [{ name: "sigma_px", value: 18 }], inputs: [mask("mask", MASK, 0.02)], outputs: [mask("mask", MADE, 0.02)] }))!.said).toBe("The edge now fades out over about 18 px; the mask covers 2.0% of the picture.");
    // A share or a setting the record does not hold is said to be unknown, never read as 0.
    expect(answerOf(record("grow", { inputs: [mask("mask", MASK, null)], outputs: [mask("mask", MADE, 0.0001)] }))!.said).toBe("The mask grew from an unknown share to under 0.1% of the picture: a setting the record does not hold.");
    expect(answerOf(record("shrink", { inputs: [mask("mask", MASK, 0.04)], outputs: [mask("mask", MADE, 0.03)] }))!.facts.at(-1)).toEqual({ label: "Shrank by", value: "a setting the record does not hold" });
    expect(answerOf(record("plug", { inputs: [mask("mask", MASK, 0.02)], outputs: [mask("mask", MADE, 0.021)] }))!.said).toBe("Filled holes up to 10% of the shape: the mask went from 2.0% to 2.1% of the picture.");
  });

  it("says what went into a new mask and the share it covers: select's kept of found, tighten's areas", () => {
    const given = [mask("mask", id("1"), 0.011), mask("mask", id("2"), 0.005), mask("mask", id("3"), 0.007)];
    const select = answerOf(record("select", { inputs: given, outputs: [mask("mask", MADE, 0.018)], measurements: [{ name: "masks_given", value: 3, unit: "masks" }, { name: "masks_kept", value: 2, unit: "masks" }, { name: "core_px", value: 18, unit: "px" }] }))!;
    expect(select.family).toBe("making");
    expect(select.said).toBe("Kept 2 of the 3 found, as one mask covering 1.8% of the picture.");
    expect(select.facts).toEqual([
      { label: "Covers", value: "1.8% of the picture" },
      { label: "Kept", value: "2 of 3 found" },
    ]);
    expect(select.faint).toEqual(given.map((one) => one.id));
    expect(select.shows).toMatchObject({ mask: MADE, maskBefore: null, kind: "mask" });
    expect(select.key).toEqual(["kept", "found"]);
    // Every mask given kept: none is drawn as found and not kept.
    expect(answerOf(record("select", { inputs: given, outputs: [mask("mask", MADE, 0.023)], measurements: [{ name: "masks_given", value: 3, unit: "masks" }, { name: "masks_kept", value: 3, unit: "masks" }] }))!.faint).toEqual([]);
    const tighten = answerOf(record("tighten", { inputs: [{ port: "image", type: "image", id: PICTURE }], outputs: [mask("mask", MADE, 0.003)], measurements: [{ name: "stroke_area_px", value: 11264, unit: "px" }, { name: "mask_area_px", value: 3145, unit: "px" }, { name: "samples", value: 40, unit: "samples" }, { name: "samples_tightened", value: 31, unit: "samples" }] }))!;
    expect(tighten.said).toBe("Tightened the stroke to the mark: 3,145 px of mask, from a stroke of 11,264 px. 31 of 40 samples tightened.");
    expect(answerOf(record("rasterize", { outputs: [mask("mask", MADE, 0.009)] }))!.said).toBe("Made a mask covering 0.9% of the picture.");
    // invert, protect and subtract change a mask you have: they show a before, kept out among it.
    const subtract = answerOf(record("subtract", { inputs: [mask("mask", MASK, 0.05)], outputs: [mask("mask", MADE, 0.04)] }))!;
    expect(subtract.shows.maskBefore).toBe(MASK);
    expect(subtract.key).toEqual(["before", "taken", "kept-out"]);
    expect(subtract.said).toBe("The mask went from 5.0% to 4.0% of the picture with subtract.");
  });

  it("counts what segment found, numbers it best first, and offers Pick what to keep", () => {
    const masks = [mask("mask", id("1"), 0.011), mask("mask", id("2"), 0.005)];
    const found = answerOf(record("segment", { arguments: [{ name: "query", value: "sun lounger" }], inputs: [{ port: "image", type: "image", id: PICTURE }], outputs: masks }))!;
    expect(found.said).toBe('Found 2 things for "sun lounger". Each is its own mask, best first.');
    expect(found.found.map((one) => [one.number, one.name, one.figures])).toEqual([
      [1, "sun lounger", "1.1%"],
      [2, "sun lounger", "0.5%"],
    ]);
    expect(found.main).toEqual({ kind: "pick", label: "Pick what to keep" });
    // Its draft is select's, given every mask found; none without select or without a mask.
    const segment = record("segment", { outputs: masks });
    expect(selectDraft(segment, [{ name: "select", title: "Pick what to keep", kit: null }])).toEqual({ task: "select", kit: null, title: "Pick what to keep", values: { mask: masks.map((one) => one.id) }, from: ["mask"], line: "the 2 masks found, to pick from" });
    expect(selectDraft(segment, [])).toBeNull();
    expect(selectDraft(record("segment"), [{ name: "select" }])).toBeNull();
    expect(found.shows).toEqual({ before: PICTURE, after: null, mask: masks[0]!.id, maskBefore: null, kind: "found" });
    const none = answerOf(record("segment", { arguments: [{ name: "kind", value: "point" }, { name: "query", value: "10 20" }] }))!;
    expect(none.said).toBe("Found nothing at that place.");
    expect(none.main).toBeNull();
  });

  it("names the classes labels found with how sure, a weak one in brass, and those not found or not known with the closest, from the record alone", () => {
    const labels = record("labels", {
      // The call's own text is not read: a CRLF or a space before a name changes nothing.
      arguments: [{ name: "classes", value: " palm\\r\\nchair\\r\\nwater\\r\\nskie" }],
      outputs: [mask("mask", id("1"), 0.131), mask("mask", id("2"), 0.0002)],
      labels: { known: [{ name: "palm", pixels: 137_000, score: 0.91 }, { name: "chair", pixels: 236, score: 0.41 }, { name: "water", pixels: 0, score: null }], unknown: [{ name: "skie", closest: ["sky", "ski"] }], unknown_left_out: 0 },
    });
    const answer = answerOf(labels)!;
    expect(answer.said).toBe("Found 2 of the 4 classes. Not found: water. Not known to this labeller: skie: the closest it knows are sky, ski.");
    expect(answer.found.map((one) => [one.name, one.figures, one.weak ?? false])).toEqual([
      ["palm", "91% sure · 13.1%", false],
      ["chair", "41% sure · 236 px · too little to trust", true],
    ]);
    expect(answer.missing).toEqual([
      { name: "water", said: "not found" },
      { name: "skie", said: "not known · sky, ski" },
    ]);
    expect(answer.facts).toEqual([
      { label: "Found", value: "2 of 4 classes" },
      { label: "Not found", value: "water", weak: true },
      { label: "Not known", value: "skie", weak: true },
    ]);
    expect(answer.main).toEqual({ kind: "save-mask", label: "Save palm mask", of: id("1") });
    expect(answer.key).toEqual(["showing"]);
    // Names the report left out count among those asked.
    const more = answerOf(record("labels", { outputs: [mask("mask", id("1"), 0.2)], labels: { known: [{ name: "sky", pixels: 20, score: 0.9 }], unknown: [{ name: "skie", closest: [] }], unknown_left_out: 3 } }))!;
    expect(more.said).toBe("Found 1 of the 5 classes. Not known to this labeller: skie, and 3 more not shown.");
  });

  it("says the share fill repainted and that nothing outside the mask changed, opens on Swipe, and saves the picture; render saves a cut-out", () => {
    const fill = answerOf(record("fill", { inputs: [{ port: "image", type: "image", id: PICTURE }, mask("mask", MASK, 0.03)], outputs: [{ port: "image", type: "image", id: MADE }, mask("mask", id("d"), 0.03)], painted_share: 0.033 }))!;
    expect(fill.said).toBe("Painted where the mask was: 3.3% of the picture changed. Nothing outside the mask did.");
    expect(fill.facts).toEqual([
      { label: "Changed", value: "3.3% of the picture" },
      { label: "Outside the mask", value: "untouched" },
    ]);
    expect(fill.main).toEqual({ kind: "save-picture", label: "Save picture", of: MADE });
    expect(fill.shows).toEqual({ before: PICTURE, after: MADE, mask: MASK, maskBefore: null, kind: "picture" });
    expect(fill.key).toEqual(["painted"]);
    const render = answerOf(record("render", { inputs: [mask("mask", MASK, 0.03)], outputs: [{ port: "image", type: "image", id: MADE }] }))!;
    expect(render.main).toEqual({ kind: "save-cutout", label: "Save cut-out", of: MADE });
    expect(render.shows.before).toBeNull();
    expect(answerOf(record("paste", { outputs: [{ port: "image", type: "image", id: MADE }] }))!.said).toBe("Pasted the fill under the mask. Nothing outside the mask changed.");
  });

  it("leaves an edit task's answer to the run page, showing its picture over the one given with its box and painted area, and saving the picture", () => {
    const removed = record("remove", { inputs: [{ port: "image", type: "image", id: PICTURE }, { port: "location", type: "location", id: id("e") }], outputs: [{ port: "image", type: "image", id: MADE }, mask("mask", MASK, 0.06), { port: "until_location", type: "location", id: id("f") }] });
    expect(answerOf(removed)).toBeNull();
    expect(plainShows(removed)).toEqual({ before: PICTURE, after: MADE, mask: MASK, maskBefore: null, kind: "picture", key: ["box", "painted"] });
    expect(editMain(removed)).toEqual({ kind: "save-picture", label: "Save picture", of: MADE });
    expect(editMain(record("measure", { outputs: [{ port: "image", type: "image", id: MADE }] }))).toBeNull();
  });
});
