// @vitest-environment happy-dom
// carry's crop (O1-59, the form's half; plan mU, task B2b): left and top are never typed. The
// draft sends the right corner either way, read from the run of view that cut the crop or
// dragged into place on the picture, and asks again when a picture changes.
import { h } from "preact";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localStore, saveDraft } from "../../api/drafts";
import type { Hello } from "../../api/types";
import { click, render } from "../../test/render";
import { cornerFromView, placedAt } from "./inputs/carry";
import { asClient, fakeClient, idOf, settle, type Fake, type Routes } from "./inputs/fake";
import { canvas, TaskForm, TaskMain } from "./TaskForm";

const [CROP, IMAGE, MASK] = [idOf("c0"), idOf("1a"), idOf("3a")];

const HELLO: Hello = {
  version: "0.1.0",
  tools: [
    {
      name: "carry",
      title: "Carry",
      kind: "primitive",
      fields: [
        { name: "mask", kind: "artifact", artifact: "mask", required: true, count: { min: 1, max: 64 } },
        { name: "crop", label: "Crop", kind: "picture", artifact: "image", required: true },
        { name: "image", label: "Picture", kind: "picture", artifact: "image", required: true },
        { name: "left", kind: "integer", required: true },
        { name: "top", kind: "integer", required: true },
      ],
    },
  ],
};

/** History: one run of view, which cut CROP from IMAGE at a quarter across and half down. */
const VIEWED: Routes = [
  ["/api/runs?output=image&action=view", () => ({ runs: [{ run: "r-view", action: "view", outputs: [{ port: "image", type: "image", id: CROP }] }], more: false })],
  ["/api/runs/r-view/record", () => ({ action: "view", arguments: [{ name: "left", value: 0.25 }, { name: "top", value: 0.5 }, { name: "right", value: 0.5 }, { name: "bottom", value: 0.9 }], inputs: [{ port: "image", id: IMAGE }] })],
];

const shown: Array<ReturnType<typeof render>> = [];
function form(fake: Fake, values: Record<string, unknown>) {
  saveDraft(localStore(), {
    kit: "tools",
    task: "carry",
    values,
    pictures: { [CROP]: { id: CROP, name: "crop.png", width: 50, height: 40 }, [IMAGE]: { id: IMAGE, name: "whole.png", width: 200, height: 100 }, [idOf("1b")]: { id: idOf("1b"), name: "other.png", width: 200, height: 100 } },
    at: 1,
  });
  const view = render(h("div", null, h(TaskForm, { hello: HELLO, client: asClient(fake), kit: "tools", task: "carry", now: () => 2_000_000, prepareDelay: 0 }), h(TaskMain, { client: asClient(fake) })));
  shown.push(view);
  return view;
}
const lastPrepared = (fake: Fake) => fake.prepare.mock.calls.at(-1)?.[1];

beforeEach(() => localStorage.clear());
afterEach(() => {
  for (const view of shown.splice(0)) if (view.root.isConnected) view.unmount();
});

describe("carry's crop", () => {
  it("reads view's corner as view snaps it, and keeps a dragged one inside the picture", () => {
    expect(cornerFromView({ left: 0.25, top: 0.5 }, { width: 200, height: 100 })).toEqual({ left: 50, top: 50 });
    expect(cornerFromView({ left: 1, top: 1 }, { width: 200, height: 100 })).toEqual({ left: 199, top: 99 });
    expect(cornerFromView({ left: "0.2", top: 0.5 }, { width: 200, height: 100 })).toBeNull();
    expect(placedAt(180.4, -5, { width: 50, height: 40 }, { width: 200, height: 100 })).toEqual({ left: 150, top: 0 });
    expect(placedAt(10.6, 20.2, { width: 50, height: 40 }, { width: 200, height: 100 })).toEqual({ left: 11, top: 20 });
  });

  it("the draft sends the right corner either way and asks again when a picture changes", async () => {
    // Read from the run of view that cut it.
    const fake = fakeClient(VIEWED);
    const view = form(fake, { mask: [MASK], crop: CROP, image: IMAGE });
    await settle(5);
    expect(lastPrepared(fake)).toEqual({ mask: [MASK], crop: CROP, image: IMAGE, left: 50, top: 50 });
    expect(view.text()).toContain("Read from the run that cut it: from 50, 50.");
    expect(view.all("#field-left, #field-top")).toHaveLength(0);
    // The picture changed: the corner is asked again; no run cut the crop from this one, so
    // the crop's outline is dragged into place, and Run waits for it.
    click(view.get(".task-field[data-field=image] .pick-link"));
    await settle();
    expect(view.text()).toContain("Give the crop and the picture it was cut from.");
    view.unmount();
    const dragged = fakeClient(VIEWED);
    const again = form(dragged, { mask: [MASK], crop: CROP, image: idOf("1b") });
    await settle(5);
    expect(again.get(".run-dock__said").textContent).toBe("Place the crop on the picture.");
    expect(again.text()).toContain("Drag the crop's outline into place on the picture.");
    const crop = canvas.get().crop!;
    expect([crop.width, crop.height, crop.at]).toEqual([50, 40, null]);
    crop.onPlace(170, 12);
    await settle();
    expect(lastPrepared(dragged)).toEqual({ mask: [MASK], crop: CROP, image: idOf("1b"), left: 150, top: 12 });
    expect(again.text()).toContain("From 150, 12: drag the outline on the picture to move it.");
    expect(canvas.get().crop!.at).toEqual({ left: 150, top: 12 });
    // The crop changed: asked again.
    click(again.get(".task-field[data-field=crop] .pick-link"));
    await settle();
    expect(canvas.get().crop).toBeUndefined();
    expect(again.text()).toContain("Give the crop and the picture it was cut from.");
  });

  it("keeps a corner dragged while the run of view is read, and drops the read", async () => {
    let answer: (value: unknown) => void = () => undefined;
    const fake = fakeClient([["/api/runs?output=image&action=view", () => new Promise((resolve) => (answer = resolve))], VIEWED[1]!]);
    const view = form(fake, { mask: [MASK], crop: CROP, image: IMAGE });
    await settle(5);
    canvas.get().crop!.onPlace(20, 30);
    await settle();
    answer(VIEWED[0]![1](""));
    await settle(5);
    expect(lastPrepared(fake)).toEqual({ mask: [MASK], crop: CROP, image: IMAGE, left: 20, top: 30 });
    expect(view.text()).toContain("From 20, 30: drag the outline on the picture to move it.");
  });
});
