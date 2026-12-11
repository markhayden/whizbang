// A record read as a person's page (frame D3b.2; plan mU, task B9b; O1-11, 43; P-F): what a
// person choosing a tool reads, taken from the records the binary embeds, and none of the
// developer's material (commands, sources, the method, the history).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readRecord, recordPicture } from "./record";

const RECORDS = resolve(__dirname, "../../../../docs/reference/tools");
const read = (name: string) => readRecord(name, readFileSync(resolve(RECORDS, `${name}.md`), "utf8"));

/** What a person's page never shows: the developer file's commands, sources and paths. */
/** The script tests copy the two trees alone, without docs/, and say so: there the records aren't read. */
const ALONE = process.env.WHIZBANG_UI_TREES_ALONE === "1";

const DEVELOPER = /SPEC\.md|crates\/|whizbang_squint|::|--store|ADR \d|`/;

describe("a tool's page", () => {
  it.skipIf(ALONE)("reads change_map as the frame does: use it and don't, two examples with their pictures, one a blind spot, what it takes, how well it works, how fast, its limits", () => {
    const record = read("change_map");
    expect(record.use).toMatch(/^After align, over the source/);
    expect(record.dont).toMatch(/^Between images that are not in one grid/);
    expect(record.takes.map((one) => one.name)).toEqual(["frame", "against"]);
    expect(record.examples.map((one) => [one.title, one.blind])).toEqual([
      ["A blob added and one moved", false],
      ["A box made grey", true],
    ]);
    const [first] = record.examples;
    expect(first!.pictures.slice(0, 3).map((one) => [one.caption, one.src])).toEqual([
      ["The source", "change_map/before.png"],
      ["The edit", "change_map/after.png"],
      ["The map", "change_map/map.png"],
    ]);
    expect(first!.look).toMatch(/^the outline of the added blob lights/);
    expect(first!.inputs).toEqual([
      { port: "frame", type: "image" },
      { port: "against", type: "image" },
    ]);
    expect(record.score).toMatchObject({ auc: 0.7679, low: 0.6143, high: 0.9444, scored: 15, items: 20 });
    expect(record.score!.said).toMatch(/^It separates fail from pass better than chance/);
    expect(record.free).toBe(true);
    expect(record.timed).toEqual({ size: "1024 × 768", ms: "44" });
    expect(record.limits[0]).toBe("Colour alone is not seen.");
    expect(record.limits[1]).toMatch(/^The inside of a changed object can stay dark while its outline lights/);
    expect(record.limits).toHaveLength(4);
  });

  it.skipIf(ALONE)("shows none of the developer's material", () => {
    for (const name of ["change_map", "remove_prompt", "grow", "measure"]) {
      const record = read(name);
      const shown = [record.use, record.dont, ...record.examples.map((one) => one.look), ...record.limits, ...record.takes.map((one) => one.said)];
      for (const words of shown) expect(words, `${name}: ${words}`).not.toMatch(/SPEC\.md|crates\/|`/);
      expect(record.examples.length, name).toBeGreaterThan(0);
      expect(record.examples.every((one) => one.pictures.length > 0), name).toBe(true);
    }
    expect(DEVELOPER.test("crates/whizbang-squint")).toBe(true);
  });

  it.skipIf(ALONE)("reads a task's record too, remove_prompt, with its examples' pictures and limits", () => {
    const record = read("remove_prompt");
    expect(record.use).toMatch(/^To remove a thing you can name in words/);
    expect(record.dont).toMatch(/^When you know where the thing is/);
    expect(record.examples.map((one) => one.title)).toEqual(["One ball", "Two balls"]);
    expect(record.limits.length).toBeGreaterThan(0);
  });

  it("fetches a picture only from the record's own folder", () => {
    expect(recordPicture("change_map", "change_map/map.png")).toBe("/api/records/change_map/map.png");
    expect(recordPicture("change_map", "grow/blob.png")).toBeNull();
    expect(recordPicture("change_map", "https://example.com/x.png")).toBeNull();
    expect(recordPicture("change_map", "change_map/../../x.png")).toBeNull();
  });
});
