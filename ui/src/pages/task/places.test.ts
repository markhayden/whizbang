// @vitest-environment happy-dom
// Places drawn on the picture (plan mU, task B2b; frame D1.3; O1-53, 71, 73, 76): the tools a
// task's fields offer; a box past the picture's edge cut to it and said; a long stroke thinned
// to what the host takes; what is drawn committed as the location the prepared call holds,
// and a click or a drag become segment's query.
import { h } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localStore, saveDraft } from "../../api/drafts";
import type { Hello, TaskField } from "../../api/types";
import { render } from "../../test/render";
import { asClient, fakeClient, idOf, settle, type Fake } from "./inputs/fake";
import { brushWidth, clipped, PATH_POINTS, shapeOf, thinned, toolsOf, type Mark } from "./places";
import { canvas, TaskForm, TaskMain } from "./TaskForm";

const IMAGE: TaskField = { name: "image", label: "Picture", kind: "picture", artifact: "image", required: true };
const PORCH = idOf("33");

const HELLO: Hello = {
  version: "0.1.0",
  kits: [
    {
      id: "rascal",
      name: "Rascal",
      tasks: [
        { name: "remove", title: "Remove at a place", kind: "recipe", fields: [IMAGE, { name: "location", label: "Where", kind: "artifact", artifact: "location", required: true, draw: ["box", "polygon"], on: "image" }] },
        { name: "repair", title: "Repair", kind: "recipe", fields: [IMAGE, { name: "stroke", label: "Stroke", kind: "artifact", artifact: "location", required: true, draw: ["stroke"], on: "image" }] },
        { name: "segment", title: "Segment", kind: "primitive", fields: [IMAGE, { name: "kind", kind: "choice", choices: ["phrase", "point", "box"] }, { name: "query", kind: "text", required: true, on: "image", canvas: "point_or_box" }] },
      ],
    },
  ],
};

const shown: Array<ReturnType<typeof render>> = [];
function form(fake: Fake, task: string) {
  saveDraft(localStore(), { kit: "rascal", task, values: { image: PORCH }, pictures: { [PORCH]: { id: PORCH, name: "porch.png", width: 200, height: 100 } }, at: 1 });
  const view = render(h("div", null, h(TaskForm, { hello: HELLO, client: asClient(fake), kit: "rascal", task, now: () => 2_000_000, prepareDelay: 0 }), h(TaskMain, { client: asClient(fake) })));
  shown.push(view);
  return view;
}
const lastPrepared = (fake: Fake) => fake.prepare.mock.calls.at(-1)?.[1];
async function draw(tool: "box" | "brush" | "line" | "point", mark: Mark) {
  canvas.get().draw!.onMark(tool, mark);
  await settle();
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  for (const view of shown.splice(0)) if (view.root.isConnected) view.unmount();
});

describe("places", () => {
  it("offers each field's tools, cuts a box past the picture's edge to it, and thins a long stroke keeping its ends", () => {
    const fields = HELLO.kits![0]!.tasks!.flatMap((task) => task.fields ?? []);
    expect(toolsOf(fields).map((one) => [one.tool, one.field.name])).toEqual([
      ["box", "location"],
      ["brush", "stroke"],
      ["point", "query"],
    ]);
    expect(clipped({ kind: "box", x: 150, y: -10, w: 80, h: 50 }, 200, 100)).toEqual({ mark: { kind: "box", x: 150, y: 0, w: 50, h: 40 }, cut: true });
    expect(clipped({ kind: "box", x: 60, y: 40, w: -20, h: -10 }, 200, 100)).toEqual({ mark: { kind: "box", x: 40, y: 30, w: 20, h: 10 }, cut: false });
    const long = Array.from({ length: 5000 }, (_, at): [number, number] => [at, Math.round(100 * Math.sin(at / 50))]);
    const kept = thinned(long, PATH_POINTS);
    expect(kept.length).toBeLessThanOrEqual(PATH_POINTS);
    expect(kept[0]).toEqual(long[0]);
    expect(kept.at(-1)).toEqual(long.at(-1));
    expect(shapeOf({ kind: "stroke", points: long, width: 6 }, ["stroke"])).toMatchObject({ kind: "stroke", radius: 3 });
    expect(brushWidth(4000, 3000)).toBe(40);
  });

  it("commits a box drawn as the location the prepared call holds, cut to the picture and said so", async () => {
    const fake = fakeClient();
    const view = form(fake, "remove");
    await settle();
    expect(canvas.get().draw?.tools).toEqual(["box"]);
    expect(view.text()).toContain("Draw box or polygon on the picture.");
    await draw("box", { kind: "box", x: 150, y: 20, w: 80, h: 30 });
    expect(fake.commitLocation).toHaveBeenCalledWith(PORCH, { kind: "box", left: 150, top: 20, right: 200, bottom: 50 });
    expect(lastPrepared(fake)).toEqual({ image: PORCH, location: idOf("7c") });
    expect(view.text()).toContain("a box 50 × 30 from 150, 20");
    expect(view.get(".clipped").textContent).toContain("trimmed to 50 × 30");
    // One drawn inside the picture is not said to be cut, and Run waits while it is kept.
    let kept: (value: { id: string }) => void = () => undefined;
    fake.commitLocation.mockImplementation(() => new Promise((resolve) => (kept = resolve)));
    await draw("box", { kind: "box", x: 10, y: 10, w: 20, h: 20 });
    expect(view.all(".clipped")).toHaveLength(0);
    expect(view.get(".run-dock__said").textContent).toBe("Keeping the place…");
    kept({ id: idOf("7d") });
    await settle();
    expect(lastPrepared(fake)).toEqual({ image: PORCH, location: idOf("7d") });
  });

  it("commits a stroke painted, and a shift-clicked piece, as the stroke the prepared call holds", async () => {
    const fake = fakeClient();
    form(fake, "repair");
    await settle();
    expect(canvas.get().draw?.tools).toEqual(["brush"]);
    await draw("brush", { kind: "stroke", points: [[10, 50], [40, 45], [80, 55]], width: 4 });
    expect(fake.commitLocation).toHaveBeenLastCalledWith(PORCH, { kind: "stroke", points: [[10, 50], [40, 45], [80, 55]], radius: 2 });
    expect(lastPrepared(fake)).toEqual({ image: PORCH, stroke: idOf("7c") });
  });

  it("makes segment's query from a click, a point, and from a drag, a box, and says which", async () => {
    const fake = fakeClient();
    const view = form(fake, "segment");
    await settle();
    expect(canvas.get().draw?.tools).toEqual(["box", "point"]);
    await draw("point", { kind: "point", x: 100, y: 50 });
    expect(view.get<HTMLInputElement>("#field-query").value).toBe("100 50");
    expect(view.get<HTMLSelectElement>("#field-kind").value).toBe("point");
    expect(lastPrepared(fake)).toEqual({ image: PORCH, kind: "point", query: "100 50" });
    await draw("box", { kind: "box", x: 20, y: 20, w: 120, h: 60 });
    expect(lastPrepared(fake)).toEqual({ image: PORCH, kind: "box", query: "20 20 140 80" });
    expect(fake.commitLocation).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
