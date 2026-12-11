// The task form's logic (plan mU, task B2a): carried from ui/src/form.test.ts, its groups
// "the form", "hello as the page reads it" and "review fixes of W1", every assertion kept,
// and the readiness B0a added (a recipient not approved), a value a field refuses, and
// "Stop before filling".
import { describe, expect, it } from "vitest";
import { backendsOf, tasksOf, type HelloBackend, type Prepared, type Task } from "../../api/types";
import { argumentsOf, callOf, choicesFor, defaultChoice, displayed, endTag, fieldError, planNeeds, readinessMark, seeded, stopBeforeFill, takesList, taskOf, unfilled, whyNotRun } from "./form";
import { PATH_POINTS, segmentQuery, shapeOf, thinned } from "./places";

const TASK: Task = {
  name: "remove_prompt",
  kit: "rascal",
  kind: "recipe",
  tools: ["segment", "select", "fill"],
  fields: [
    { name: "image", kind: "picture", required: true, artifact: "image" },
    { name: "prompt", kind: "text", required: true },
    { name: "filler", kind: "backend", capability: "fill" },
    { name: "images", kind: "pictures", artifact: "image", count: { min: 1, max: 3 } },
  ],
};

const BACKENDS: HelloBackend[] = [
  { capability: "fill", name: "cloud-fill", ready: true, default: true },
  { capability: "fill", name: "other-fill", ready: false, missing: "no_key", why: "not ready: no key" },
  { capability: "judge", name: "cloud-judge", ready: true },
];

describe("the form", () => {
  it("sends each field that says something, trimmed, and nothing blank", () => {
    expect(argumentsOf(TASK, { image: "sha256:a", prompt: "  the hose ", filler: "", images: [], other: "x" })).toEqual({ image: "sha256:a", prompt: "the hose" });
    expect(unfilled(TASK, { prompt: " " })).toEqual(["Image", "Prompt"]);
  });

  it("sends a field that takes a list of identities a list, of one pick or two, and one identity alone otherwise", () => {
    // Finding O1-47: select's masks were sent as one identity, and refused.
    const select: Task = {
      name: "select",
      fields: [
        { name: "mask", kind: "artifact", artifact: "mask", required: true, count: { min: 1, max: 64 } },
        { name: "exclude", kind: "text" },
        { name: "use_case", kind: "choice", choices: ["remove", "edit"] },
      ],
    };
    const [one, two] = [`sha256:${"11".repeat(32)}`, `sha256:${"22".repeat(32)}`];
    expect(argumentsOf(select, { mask: one, use_case: "remove" })).toEqual({ mask: [one], use_case: "remove" });
    expect(argumentsOf(select, { mask: [one], exclude: "200 800 320 990", use_case: "remove" })).toEqual({ mask: [one], exclude: "200 800 320 990", use_case: "remove" });
    expect(argumentsOf(select, { mask: [two, one] })).toEqual({ mask: [two, one] });
    expect(argumentsOf(select, { mask: [] })).toEqual({});
    expect(unfilled(select, { mask: [] })).toEqual(["Mask"]);
    const close: Task = { name: "close", fields: [{ name: "mask", kind: "artifact", artifact: "mask", required: true, count: null }] };
    expect(argumentsOf(close, { mask: one })).toEqual({ mask: one });
    expect(takesList(select.fields![0]!)).toBe(true);
    expect(takesList(close.fields![0]!)).toBe(false);
    expect(takesList({ name: "box", kind: "artifact", artifact: "location", count: { min: 0, max: 1 } })).toBe(false);
    // A list of pictures is a list too.
    expect(argumentsOf(TASK, { images: one })).toEqual({ images: [one] });
  });

  it("offers a backend field's choices from its own preparations, else from hello", () => {
    const field = TASK.fields![2]!;
    expect(choicesFor(field, null, BACKENDS).map((c) => [c.value, c.readiness])).toEqual([
      ["cloud-fill", "ready"],
      ["other-fill", "no_key"],
    ]);
    const prepared: Prepared = { ready: true, choices: { filler: [{ value: "sam3", ready: false, kind: "not_installed", size: 3_400_000_000 }] } };
    expect(choicesFor(field, prepared, BACKENDS)).toEqual([{ value: "sam3", label: "sam3", readiness: "not_installed", size: 3_400_000_000, why: undefined }]);
    expect(defaultChoice(field, BACKENDS)).toBe("cloud-fill");
    // A recipient not approved (task B0a), and a choice the host refuses on its own.
    const refused = { ready: true, choices: { filler: [{ value: "remote-fill", ready: false, kind: "not_approved", why: "not approved to receive source images", classes: ["source_images"] }, { value: "odd", ready: false, kind: "refused", why: "no" }] } } as unknown as Prepared;
    const said = choicesFor(field, refused, BACKENDS);
    expect(said.map((c) => [c.value, c.readiness, readinessMark(c.readiness).text])).toEqual([
      ["remote-fill", "not_approved", "NOT APPROVED"],
      ["odd", "refused", "NOT READY"],
    ]);
    expect(said[0]?.classes).toEqual(["source_images"]);
    expect(readinessMark("ready").text).toBe("READY");
    expect(readinessMark("no_key").text).toBe("NO KEY");
    expect(readinessMark("not_installed", 3_400_000_000).text).toBe("GET · 3.4 GB");
  });

  it("says checking, not not ready, for a backend hello is not sure of before any preparation answers", () => {
    const field = TASK.fields![2]!;
    const unsure: HelloBackend[] = [...BACKENDS, { capability: "fill", name: "third-fill", ready: false, missing: null }];
    expect(choicesFor(field, null, unsure).map((c) => [c.value, c.readiness])).toEqual([
      ["cloud-fill", "ready"],
      ["other-fill", "no_key"],
      ["third-fill", "checking"],
    ]);
    // Once a preparation has settled, answered or failed, with nothing more said of it:
    // not ready.
    expect(choicesFor(field, null, unsure, true).map((c) => c.readiness)).toEqual(["ready", "no_key", "other"]);
  });

  it("says why Run cannot be pressed, and nothing once a ready preparation has a handle", () => {
    const values = { image: "sha256:a", prompt: "hose" };
    expect(whyNotRun(TASK, {}, null, false)).toBe("Give Image, Prompt.");
    expect(whyNotRun(TASK, values, null, true)).toBe("Checking…");
    expect(whyNotRun(TASK, values, { ready: false, missing: [{ capability: "judge", kind: "other", why: "the judge is out" }] }, false)).toBe("judge: the judge is out");
    // A key that is not set: the host's plain sentence, which names the variable to set.
    expect(whyNotRun(TASK, values, { ready: false, missing: [{ capability: "fill", kind: "no_key", why: "the filler needs FAL_KEY in your env file" }] }, false)).toBe("The filler needs FAL_KEY in your env file.");
    expect(whyNotRun(TASK, values, { ready: false, refused: true, why: "no such picture" }, false)).toBe("no such picture");
    expect(whyNotRun(TASK, values, { ready: true, handle: "h" }, false)).toBeNull();
    // A value a field does not take is said in the field's own words, before all else.
    expect(whyNotRun(TASK, values, { ready: true, handle: "h" }, false, { invalid: { prompt: "At least 64." } })).toBe("At least 64.");
    expect(whyNotRun(TASK, {}, null, true, { invalid: { prompt: "At least 64." } })).toBe("At least 64.");
    // A picture on its way, or a location being committed, holds Run with what is happening.
    expect(whyNotRun(TASK, {}, null, false, { pending: "Uploading…" })).toBe("Uploading…");
    expect(whyNotRun(TASK, values, { ready: true, handle: "h" }, false, { pending: "Checking…" })).toBe("Checking…");
    // A preparation that failed says so, not that it is being made; one being made again says that.
    expect(whyNotRun(TASK, values, null, false, { failed: true })).toBe("The call could not be prepared.");
    expect(whyNotRun(TASK, values, null, true, { failed: true })).toBe("Checking…");
  });

  it("lays out each need's bound for the run dock", () => {
    expect(planNeeds({ ready: true, needs: [{ capability: "fill", backend: "cloud-fill", model: "fill", requests: 2, each: 0.04, bound: 0.08 }] })).toEqual([
      { capability: "fill", backend: "cloud-fill", model: "fill", requests: 2, each: 0.04, total: 0.08, local: undefined },
    ]);
    // A need that is not ready says why, and is neither local nor free.
    expect(planNeeds({ ready: false, needs: [{ capability: "fill", backend: "remote-fill", requests: 1, each: 0, bound: 0, local: false, ready: false, why: "not approved" }] })[0]).toMatchObject({ ready: false, why: "not approved" });
  });

  it("turns what was drawn into the shape a location takes, and segment's query", () => {
    expect(shapeOf({ kind: "box", x: 2, y: 3, w: 10, h: 5 }, ["box", "polygon"])).toEqual({ kind: "box", left: 2, top: 3, right: 12, bottom: 8 });
    expect(shapeOf({ kind: "box", x: 0, y: 0, w: 1, h: 1 }, ["polygon"])?.kind).toBe("polygon");
    expect(shapeOf({ kind: "stroke", points: [[0, 0], [4, 4]], width: 12 }, ["stroke"])).toEqual({ kind: "stroke", points: [[0, 0], [4, 4]], radius: 6 });
    expect(shapeOf({ kind: "stroke", points: [[0, 0], [4, 4]], width: 12 }, ["box"])).toBeNull();
    expect(segmentQuery({ kind: "point", x: 5, y: 6 })).toEqual({ kind: "point", query: "5 6" });
    expect(segmentQuery({ kind: "box", x: 1, y: 2, w: 3, h: 4 })).toEqual({ kind: "box", query: "1 2 4 6" });
  });

  it("tags an ended run by its verdict, else its outcome", () => {
    expect(endTag("completed", "fail")).toBe("fail");
    expect(endTag("completed", null)).toBe("done");
    expect(endTag("cancelled", undefined)).toBe("cancelled");
    expect(endTag("invalid", undefined)).toBe("error");
  });

  it("says what a number field refuses in its own words, and never sends it", () => {
    const field = { name: "radius", kind: "integer" as const, min: 1, max: 64, required: false };
    expect(fieldError(field, "")).toBeNull();
    expect(fieldError(field, "8")).toBeNull();
    expect(fieldError(field, "0")).toBe("At least 1.");
    expect(fieldError(field, "65")).toBe("At most 64.");
    expect(fieldError(field, "2.5")).toBe("A whole number.");
    expect(fieldError(field, "8px")).toBe("A number.");
    expect(fieldError({ name: "x", kind: "number", required: true }, " ")).toBe("Give a value.");
  });

  it("stops a recipe before its fill when it can hand back the step before, and only then", () => {
    const remove: Task = { name: "remove", kind: "recipe", tools: ["rasterize", "grow", "feather", "fill"], outputs: [{ name: "image", type: "image" }, { name: "until_feather_mask", type: "mask" }], fields: [{ name: "image", kind: "picture", required: true }] };
    expect(stopBeforeFill(remove)).toBe("feather");
    expect(callOf(remove, { image: "sha256:a" }, true)).toEqual({ image: "sha256:a", until: "feather" });
    expect(callOf(remove, { image: "sha256:a" }, false)).toEqual({ image: "sha256:a" });
    expect(stopBeforeFill({ ...remove, outputs: [] })).toBeNull();
    expect(stopBeforeFill({ ...remove, kind: "primitive" })).toBeNull();
    expect(stopBeforeFill({ ...remove, tools: ["fill"] })).toBeNull();
  });
});

describe("hello as the page reads it", () => {
  it("takes backends that are not a list as none, and lists every task and tool with its kit", () => {
    expect(backendsOf({ version: "1", backends: { refused: "x" } as unknown as [] })).toEqual([]);
    expect(backendsOf(null)).toEqual([]);
    const hello = { version: "1", kits: [{ id: "squint", tasks: [{ name: "check" }] }], tools: [{ name: "view", kind: "primitive" as const, kit: null }] };
    const all = tasksOf(hello);
    expect(all.map((task) => [task.name, task.kit])).toEqual([
      ["check", "squint"],
      ["view", null],
    ]);
    // A route's task: of its kit, or a tool under any kit's name.
    expect(taskOf(hello, "squint", "check")?.name).toBe("check");
    expect(taskOf(hello, "tools", "view")?.name).toBe("view");
    expect(taskOf(hello, "squint", "nothing")).toBeUndefined();
  });
});

describe("review fixes of W1", () => {
  it("thins a long stroke to the host's limit, keeping its ends", () => {
    const points: Array<[number, number]> = Array.from({ length: 2000 }, (_, at) => [at / 4, 50 + 40 * Math.sin(at / 30)]);
    const shape = shapeOf({ kind: "stroke", points, width: 12 }, ["stroke"]);
    expect(shape?.kind).toBe("stroke");
    const kept = shape && "points" in shape ? shape.points : [];
    expect(kept.length).toBeGreaterThan(2);
    expect(kept.length).toBeLessThanOrEqual(PATH_POINTS);
    expect(kept[0]).toEqual(points[0]);
    expect(kept[kept.length - 1]).toEqual(points[points.length - 1]);
    // A straight line of 2,000 points is two; a cap below what simplification keeps holds.
    const straight: Array<[number, number]> = Array.from({ length: 2000 }, (_, at) => [at, at]);
    expect(thinned(straight, PATH_POINTS)).toEqual([
      [0, 0],
      [1999, 1999],
    ]);
    expect(thinned(points, 10)).toHaveLength(10);
  });

  it("seeds a choice, a yes-or-no, a small whole number and a backend with what each shows", () => {
    const task: Task = {
      name: "t",
      fields: [
        { name: "mode", kind: "choice", choices: ["a", "b"] },
        { name: "strict", kind: "boolean" },
        { name: "attempts", kind: "integer", min: 1, max: 3, default: 3 },
        { name: "filler", kind: "backend", capability: "fill" },
        { name: "words", kind: "text" },
        { name: "size", kind: "number" },
      ],
    };
    const values = seeded(task, { mode: "b" }, BACKENDS);
    expect(values).toEqual({ mode: "b", strict: false, attempts: 3, filler: "cloud-fill" });
    for (const field of task.fields ?? []) expect(displayed(field, values[field.name], BACKENDS)).toEqual(values[field.name]);
    expect(argumentsOf(task, values)).toEqual(values);
    // Nothing new to seed: the same object back.
    expect(seeded(task, values, BACKENDS)).toBe(values);
  });

  it("names the backend the host resolved, and the default only when it names none", () => {
    const prepared: Prepared = { ready: true, needs: [{ capability: "fill", backend: "other-fill", model: "m", requests: 1, each: 0.04, bound: 0.04 }] };
    expect(planNeeds(prepared, BACKENDS)[0]?.backend).toBe("other-fill");
    const unnamed: Prepared = { ready: true, needs: [{ capability: "fill", backend: "", model: "m", requests: 1, each: 0.04, bound: 0.04 }] };
    expect(planNeeds(unnamed, BACKENDS)[0]?.backend).toBe("cloud-fill");
  });
});
