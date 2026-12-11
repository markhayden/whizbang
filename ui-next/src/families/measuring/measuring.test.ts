// Measuring's answer (plan mU, task B4b; frames 07b and D1.6): MEASURED, never a verdict;
// every picture it was given and made a view of its own, in order, with no compare on a map;
// the evidence picture with its key, and edge_similarity's two edge maps; the measurements by
// their glossary names; the blind spot; and the worst spot of a series said in words.
import { describe, expect, it } from "vitest";
import type { RunRecordView } from "../../api/resume";
import { answerOf } from "../answers";
import { familyOf } from "../family";
import { measureName, measureValue } from "./answer";

const id = (hex: string) => `sha256:${hex.repeat(64).slice(0, 64)}`;
const FRAME = id("a");
const AGAINST = id("b");
const MAP = id("c");

function record(action: string, more: Partial<RunRecordView> = {}): RunRecordView {
  return { run: "r-1", action, outcome: "completed", arguments: [], inputs: [], outputs: [], ...more };
}

describe("measuring's answer", () => {
  it("shows change_map's map, its evidence with its key, and both pictures in order, saying the share changed in words", () => {
    const mapped = answerOf(
      record("change_map", {
        inputs: [
          { port: "frame", type: "image", id: FRAME },
          { port: "against", type: "image", id: AGAINST },
        ],
        outputs: [{ port: "map", type: "image", id: MAP }],
        measurements: [{ name: "changed_fraction", value: 0.0065, unit: "ratio" }],
        evidence: { name: "change_map-evidence.png", key: "Red: the pixels counted." },
      } as Partial<RunRecordView>),
    )!;
    expect(familyOf("change_map")).toBe("measuring");
    expect(mapped.badge).toBe("measured");
    expect(mapped.said).toBe("0.7% of the picture changed in structure.");
    expect(mapped.views!.map((one) => [one.label, one.kind])).toEqual([
      ["Map", "picture"],
      ["Evidence", "diagnostic"],
      ["Frame", "picture"],
      ["Against", "picture"],
    ]);
    expect(mapped.views![1]).toMatchObject({ run: "r-1", name: "change_map-evidence.png", legend: "Red: the pixels counted." });
    // No compare: the viewer's own views (Swipe) are not offered on a map.
    expect(mapped.shows.kind).toBe("other");
    expect(mapped.facts).toEqual([
      { label: "Changed", value: "0.7% of the picture" },
      { label: "Blind spot", value: "It doesn't see a change of colour alone, only of structure." },
    ]);
    expect(mapped.main).toEqual({ kind: "save-picture", label: "Save map", of: MAP });
  });

  it("shows edge_similarity's evidence and its two edge maps, with no picture made, and its score in words", () => {
    const scored = answerOf(
      record("edge_similarity", {
        inputs: [
          { port: "frame", type: "image", id: FRAME },
          { port: "against", type: "image", id: AGAINST },
        ],
        measurements: [
          { name: "edge_similarity", value: 0.97512345, unit: "ratio" },
          { name: "edge_energy", value: 0.0238, unit: "intensity per pixel" },
        ],
        evidence: { name: "edge_similarity-evidence.png", key: "White: an edge in both images." },
        diagnostics: [{ name: "edge_similarity-evidence.png" }, { name: "edge_similarity-frame-edges.png" }, { name: "edge_similarity-against-edges.png" }, { name: "edge_similarity.json" }],
      } as Partial<RunRecordView>),
    )!;
    expect(scored.said).toBe("The edges match: 0.98 of 1.");
    expect(scored.views!.map((one) => one.label)).toEqual(["Evidence", "Frame's edges", "Against's edges", "Frame", "Against"]);
    expect(scored.facts.slice(0, 2)).toEqual([
      { label: "edge similarity", value: "0.98" },
      { label: "edge energy", value: "0.024 intensity per pixel" },
    ]);
    expect(scored.main).toBeNull();
  });

  it("opens a measure on its chart beside the picture it measured, and says its worst spot in words once its series are read", () => {
    const S1 = id("d");
    const S2 = id("e");
    const measure = record("measure", {
      inputs: [
        { port: "after", type: "image", id: FRAME },
        { port: "mask", type: "mask", id: MAP, on: FRAME },
      ],
      outputs: [
        { port: "continuity", type: "series", id: S1 },
        { port: "tone_step", type: "series", id: S2 },
      ],
    });
    const waiting = answerOf(measure)!;
    expect(waiting.views![0]).toEqual({ id: "measured", label: "Measured", kind: "chart", picture: FRAME, series: [S1, S2] });
    expect(waiting.said).toBe("Measured 2 measures row by row.");
    expect(answerOf(measure, { spots: [{ number: 1, row: 245, series: "tone_step", times: 49.9, value: 20 }] })!.said).toBe("Measured 2 measures row by row; the worst is tone step at row 245, 49.9× its usual.");
    expect(answerOf(measure, { spots: [] })!.said).toBe("Measured 2 measures row by row; no row is past its usual.");
    expect([measureName("texture_match"), measureName("changed_fraction"), measureValue(4.8, "ΔL"), measureValue(0.4, "ratio")]).toEqual(["texture", "changed fraction", "4.8 ΔL", "0.4"]);
  });

  it("labels every picture and mask a run made, numbered when a port made several (O1-30)", () => {
    const T = id("f");
    const many = answerOf(
      record("details", {
        inputs: [{ port: "image", type: "image", id: FRAME }],
        outputs: [
          { port: "images", type: "image", id: AGAINST },
          { port: "images", type: "image", id: T },
          { port: "map", type: "image", id: MAP },
          { port: "mask", type: "mask", id: AGAINST, on: FRAME },
          { port: "mask", type: "mask", id: T, on: null },
        ],
      }),
    )!;
    expect(many.views!.map((one) => one.label)).toEqual(["Picture 1", "Picture 2", "Map", "Mask 1", "Mask 2", "Picture"]);
    expect(many.views!.map((one) => (one as { of: string }).of)).toEqual([AGAINST, T, MAP, AGAINST, T, FRAME]);
    expect(many.views![3]).toMatchObject({ kind: "mask", on: FRAME });
    expect(many.views![4]).toMatchObject({ kind: "mask", on: null });
  });
});
