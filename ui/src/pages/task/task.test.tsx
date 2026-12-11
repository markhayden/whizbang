// @vitest-environment happy-dom
// The task form as a page (plan mU, task B2a; frames 01, D1.9, D4.06): a task of any kit,
// a third one too, opens its form with its heading; a picture given by upload is prepared;
// Run is pressed only on the preparation of exactly the values shown; a choice not ready is
// said on the form with its way out; the draft is said when the form opens again and is
// forgotten once the run starts; and the form links to its task's page (plan mU, task P1).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type Client } from "../../api/client";
import { draftOf, localStore, saveDraft } from "../../api/drafts";
import type { Hello, Picture, Prepared } from "../../api/types";
import { click, expectShownAsText, HOSTILE, input, render } from "../../test/render";
import { TaskForm } from "./TaskForm";

const PORCH: Picture = { id: `sha256:${"ab".repeat(32)}`, name: "porch.png", width: 64, height: 48 };

const HELLO: Hello = {
  version: "0.1.0",
  kits: [
    {
      id: "rascal",
      name: "Rascal",
      tasks: [
        {
          name: "remove_prompt",
          title: "Remove what you name",
          kind: "recipe",
          purpose: HOSTILE,
          tools: ["segment", "fill"],
          outputs: [{ name: "image", type: "image" }, { name: "until_segment_mask", type: "mask" }],
          fields: [
            { name: "image", label: "Picture", kind: "picture", artifact: "image", required: true },
            { name: "protect", label: "Keep out", kind: "artifact", artifact: "mask", required: false },
            { name: "prompt", label: "What to remove", kind: "text", required: true },
            { name: "radius", label: "Radius", kind: "integer", min: 1, max: 64 },
            { name: "filler", label: "Filler", kind: "backend", capability: "fill" },
          ],
        },
      ],
    },
    { id: "tinker", name: "Tinker", line: "fake actions", tasks: [{ name: "echo_picture", title: "Echo a picture", kind: "recipe", fields: [{ name: "image", kind: "picture", artifact: "image", required: true }] }] },
  ],
  backends: [
    { capability: "fill", name: "cloud-fill", ready: true, default: true },
    { capability: "fill", name: "remote-fill", ready: true },
  ],
};

const READY: Prepared = { ready: true, handle: "h1", needs: [{ capability: "fill", backend: "cloud-fill", requests: 1, each: 0, bound: 0, local: true }], bound: 0 };

function client(answer: (args: Record<string, unknown>) => Prepared = () => READY) {
  return {
    prepare: vi.fn((_action: string, args: Record<string, unknown>) => Promise.resolve(answer(args))),
    request: vi.fn(() => Promise.resolve({ epoch: 1, allowance: 10, left: 10 })),
    upload: vi.fn(() => Promise.resolve(PORCH)),
    openRuns: vi.fn(() => Promise.resolve([])),
    onSettled: vi.fn(() => () => undefined),
    blobUrl: vi.fn(() => Promise.resolve("blob:porch")),
    start: vi.fn(() => Promise.resolve({ run: "run-1", requestId: "r" })),
  };
}

async function settle(times = 2) {
  for (let at = 0; at < times; at += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

/** Every form a case rendered, unmounted after it, so no form of another case hears its keys. */
const shown: Array<ReturnType<typeof render>> = [];

function form(made: ReturnType<typeof client>, task = "remove_prompt", kit = "rascal", go = vi.fn()) {
  const view = render(<TaskForm hello={HELLO} client={made as unknown as Client} kit={kit} task={task} go={go} now={() => 2_000_000} prepareDelay={0} />);
  shown.push(view);
  return view;
}

async function givePicture(view: ReturnType<typeof render>) {
  const file = view.get<HTMLInputElement>("input[type=file]#field-image");
  Object.defineProperty(file, "files", { value: [new File(["x"], "porch.png", { type: "image/png" })], configurable: true });
  await act(async () => {
    file.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
}

const run = (view: ReturnType<typeof render>) => view.get<HTMLButtonElement>(".run-dock__run");

beforeEach(() => localStorage.clear());
afterEach(() => {
  for (const view of shown.splice(0)) if (view.root.isConnected) view.unmount();
});

describe("the task form", () => {
  it("opens a third kit's task with its heading, and says a task this build lacks", () => {
    const view = form(client(), "echo_picture", "tinker");
    expect(view.get("h1").textContent).toBe("Echo a picture");
    expect(view.text()).toContain("TINKER");
    view.unmount();
    expect(form(client(), "nothing").text()).toContain("This build has no task named nothing.");
  });

  it("links a task to its record's page, and a tool to the tool's", () => {
    const view = form(client());
    expect(view.get(".task-form__record").textContent).toBe("Read this task's record");
    expect(view.get(".task-form__record").getAttribute("href")).toBe("#/record/remove_prompt");
    view.unmount();
    const tools = { ...HELLO, kits: [...HELLO.kits!, { id: "tools", name: "Tools", tasks: [{ name: "change_map", title: "Change map", kind: "primitive", fields: [] }] }] } as Hello;
    const tool = render(<TaskForm hello={tools} client={client() as unknown as Client} kit="tools" task="change_map" go={vi.fn()} now={() => 2_000_000} prepareDelay={0} />);
    shown.push(tool);
    expect(tool.get(".task-form__record").textContent).toBe("Read this tool's record");
    expect(tool.get(".task-form__record").getAttribute("href")).toBe("#/record/change_map");
  });

  it("prepares the call of a picture given by upload and the words typed, and runs only that preparation", async () => {
    const made = client();
    const go = vi.fn();
    const view = form(made, "remove_prompt", "rascal", go);
    expectShownAsText(view);
    expect(view.text()).toContain("EXPERIMENTAL");
    expect(run(view).disabled).toBe(true);
    expect(view.get(".run-dock__said").textContent).toBe("Give Picture, What to remove.");
    await givePicture(view);
    expect(view.text()).toContain("porch.png");
    input(view.get<HTMLInputElement>("#field-prompt"), "the hose");
    await settle();
    expect(made.prepare).toHaveBeenLastCalledWith("remove_prompt", { image: PORCH.id, prompt: "the hose", filler: "cloud-fill" });
    expect(run(view).disabled).toBe(false);
    // A value the field refuses: Run goes off saying so, and the call is not prepared again.
    const asked = made.prepare.mock.calls.length;
    input(view.get<HTMLInputElement>("#field-radius"), "0");
    await settle();
    expect(view.get(".task-field--refused").textContent).toContain("At least 1.");
    expect(run(view).disabled).toBe(true);
    expect(made.prepare.mock.calls.length).toBe(asked);
    input(view.get<HTMLInputElement>("#field-radius"), "8");
    await settle();
    expect(made.prepare).toHaveBeenLastCalledWith("remove_prompt", { image: PORCH.id, prompt: "the hose", filler: "cloud-fill", radius: 8 });
    // The draft is kept while the form is filled, and forgotten once the run starts.
    expect(draftOf(localStore(), "remove_prompt")?.values).toMatchObject({ prompt: "the hose", radius: 8 });
    click(run(view));
    await settle();
    expect(made.start).toHaveBeenCalledWith({ action: "remove_prompt", arguments: { image: PORCH.id, prompt: "the hose", filler: "cloud-fill", radius: 8 }, handle: "h1" });
    expect(go).toHaveBeenCalledWith("#/run/run-1");
    expect(draftOf(localStore(), "remove_prompt")).toBeUndefined();
  });

  it("holds Run on an answer of another call, and prepares again after a stale start", async () => {
    let wait: ((prepared: Prepared) => void) | null = null;
    const made = client();
    made.prepare.mockImplementation((_action: string, args: Record<string, unknown>) => (args.prompt === "slow" ? new Promise<Prepared>((resolve) => (wait = resolve)) : Promise.resolve(READY)));
    const view = form(made);
    await givePicture(view);
    input(view.get<HTMLInputElement>("#field-prompt"), "slow");
    await settle();
    input(view.get<HTMLInputElement>("#field-prompt"), "the hose");
    await settle();
    // The slow answer comes back last, of the call before: dropped, and Run stays on the newest.
    await act(async () => wait?.({ ready: false, missing: [{ capability: "fill", kind: "other", why: "old" }] }));
    expect(run(view).disabled).toBe(false);
    made.start.mockImplementationOnce(() => Promise.reject(new ApiError(409, "The preparation is stale.", "stale")));
    const before = made.prepare.mock.calls.length;
    click(run(view));
    await settle();
    expect(view.get("[role=alert]").textContent).toContain("prepared again");
    expect(made.prepare.mock.calls.length).toBe(before + 1);
  });

  it("says a choice that is not ready on the form, with Approve… for a recipient not approved", async () => {
    const made = client((args) =>
      args.filler === "remote-fill"
        ? { ready: false, missing: [{ capability: "fill", kind: "not_approved", why: "not approved to receive source_images" }], choices: { filler: [{ value: "cloud-fill", ready: true, kind: "ready" }, { value: "remote-fill", ready: false, kind: "not_approved", why: "not approved to receive source_images" }] } }
        : { ...READY, choices: { filler: [{ value: "cloud-fill", ready: true, kind: "ready" }, { value: "remote-fill", ready: false, kind: "not_approved", why: "not approved to receive source_images" }] } },
    );
    const view = form(made);
    await givePicture(view);
    input(view.get<HTMLInputElement>("#field-prompt"), "the hose");
    await settle();
    click(view.get("#field-filler"));
    expect(view.all(".task-choices__row").map((row) => row.textContent)).toEqual(["cloud-fillREADY", "remote-fillNOT APPROVED"]);
    const remote = view.all<HTMLInputElement>(".task-choices__row input")[1]!;
    await act(async () => {
      remote.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await settle();
    expect(run(view).disabled).toBe(true);
    // Said once, on the form with its way out; the dock says which need is not ready.
    expect(view.get(".run-dock__said").textContent).toBe("Not ready: fill. See above.");
    expect(view.get(".not-ready").textContent).toContain("remote-fill isn't ready");
    expect(view.text().split("not approved to receive source_images")).toHaveLength(2);
    expect(view.get<HTMLAnchorElement>(".not-ready a").textContent).toBe("Approve…");
    // It opens Models on the review of the recipient this filler sends to (task B8).
    expect(view.get<HTMLAnchorElement>(".not-ready a").getAttribute("href")).toBe("#/models?approve=fill.remote-fill");
  });

  it("keeps what a draft carries that the form does not own, through every save, until it starts over", async () => {
    const carried = { kept: { set: 1 }, jobOf: { example: "e1" }, example: { id: "e1", fellBack: [] }, sent: { run: "r0" }, chain: { digest: "d", step: 1 } };
    saveDraft(localStore(), { kit: "rascal", task: "remove_prompt", values: { image: PORCH.id, prompt: "x" }, pictures: { [PORCH.id]: PORCH }, at: 1, ...carried });
    const view = form(client());
    await settle();
    input(view.get<HTMLInputElement>("#field-prompt"), "xy");
    await settle();
    const saved = draftOf(localStore(), "remove_prompt");
    expect(saved?.values.prompt).toBe("xy");
    expect(saved?.kept).toEqual({ set: 1 });
    expect(saved).toMatchObject(carried);
    click(view.get(".task-form__link"));
    await settle();
    input(view.get<HTMLInputElement>("#field-prompt"), "z");
    await settle();
    expect(draftOf(localStore(), "remove_prompt")?.kept).toBeUndefined();
  });

  it("sends nothing on ⌘↵ while the call on screen is not the one prepared, nor a paid run over what is left", async () => {
    let wait: ((prepared: Prepared) => void) | null = null;
    const made = client();
    made.prepare.mockImplementation((_action: string, args: Record<string, unknown>) =>
      args.prompt === "edited" ? new Promise<Prepared>((resolve) => (wait = resolve)) : args.prompt === "refused" ? Promise.reject(new ApiError(422, "no such field")) : Promise.resolve(READY),
    );
    const view = form(made);
    await givePicture(view);
    input(view.get<HTMLInputElement>("#field-prompt"), "the hose");
    await settle();
    expect(run(view).disabled).toBe(false);
    input(view.get<HTMLInputElement>("#field-prompt"), "edited");
    await settle();
    const key = () => act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true })));
    key();
    await settle();
    expect(made.start).not.toHaveBeenCalled();
    // The call on screen could not be prepared: the earlier answer, of another call, is never run.
    input(view.get<HTMLInputElement>("#field-prompt"), "refused");
    await settle();
    expect(view.get(".run-dock__said").textContent).toBe("The call could not be prepared.");
    key();
    await settle();
    expect(made.start).not.toHaveBeenCalled();
    await act(async () => wait?.({ ...READY, handle: "h2" }));
    await settle();
    // A paid run whose worst case is over what is left: the review offers no Run, and the key starts nothing.
    made.request.mockImplementation(() => Promise.resolve({ epoch: 1, allowance: 1, left: 0.01 }));
    made.prepare.mockImplementation(() => Promise.resolve({ ready: true, handle: "h3", needs: [{ capability: "fill", backend: "cloud-fill", requests: 1, each: 0.04, bound: 0.04 }], bound: 0.04 }));
    // The draft of the call on screen was kept: nothing ran.
    expect(draftOf(localStore(), "remove_prompt")?.values.prompt).toBe("refused");
    view.unmount();
    const paid = form(made);
    await settle();
    expect(paid.get(".dock-cost").getAttribute("aria-label")).toBe("RUN DOCK · OVER WHAT'S LEFT");
    key();
    await settle();
    expect(made.start).not.toHaveBeenCalled();
  });

  it("says a draft when the form opens again, starts over on asking, and stops before filling when ticked", async () => {
    saveDraft(localStore(), { kit: "rascal", task: "remove_prompt", values: { image: PORCH.id, prompt: "the hose" }, pictures: { [PORCH.id]: PORCH }, at: 2_000_000 - 8 * 60_000 });
    const made = client();
    const view = form(made);
    await settle();
    expect(view.get(".task-form__draft").textContent).toContain("Kept 8m ago");
    expect(view.text()).toContain("porch.png");
    click(view.get("#field-stop"));
    await settle();
    expect(made.prepare).toHaveBeenLastCalledWith("remove_prompt", { image: PORCH.id, prompt: "the hose", filler: "cloud-fill", until: "segment" });
    click(view.get(".task-form__link"));
    await settle();
    expect(view.all(".task-form__draft")).toHaveLength(0);
    expect(draftOf(localStore(), "remove_prompt")).toBeUndefined();
    expect(view.get<HTMLInputElement>("#field-prompt").value).toBe("");
  });

  it("keeps a Continue draft through a change only later steps take, and lets it go for one an earlier step takes", async () => {
    const mask = `sha256:${"cd".repeat(32)}`;
    const continuing = () =>
      saveDraft(localStore(), {
        kit: "rascal",
        task: "remove_prompt",
        values: { image: PORCH.id, prompt: "the hose", filler: "cloud-fill" },
        pictures: { [PORCH.id]: PORCH },
        at: 1,
        kept: { from: "fill", from_segment_mask: mask },
        continued: { continues: { run: "r-0", step: "segment" }, case: "stopped", kept_steps: ["segment"], runs: ["fill"], again: [], before: ["prompt"], dropped: ["from", "from_segment_mask"] },
      });
    // A picture given again, which only the fill takes here: still a continue, from the fill.
    continuing();
    const made = client();
    const view = form(made);
    await settle();
    expect(view.get(".task-form__kept").textContent).toBe("Continues r-0: keeps segment; runs fill.");
    click(view.all("button").find((button) => button.textContent === "Change")!);
    await givePicture(view);
    expect(made.prepare).toHaveBeenLastCalledWith("remove_prompt", { image: PORCH.id, prompt: "the hose", filler: "cloud-fill", from: "fill", from_segment_mask: mask });
    click(run(view));
    await settle();
    expect((made.start.mock.calls as unknown as unknown[][])[0]?.[0]).toMatchObject({ arguments: { from: "fill", from_segment_mask: mask }, continues: { run: "r-0", step: "segment" } });
    view.unmount();
    // The words, which the segmenter takes: an ordinary run of the whole recipe.
    continuing();
    const other = client();
    const changed = form(other);
    await settle();
    input(changed.get<HTMLInputElement>("#field-prompt"), "the rake");
    await settle();
    expect(other.prepare).toHaveBeenLastCalledWith("remove_prompt", { image: PORCH.id, prompt: "the rake", filler: "cloud-fill" });
    expect(changed.all(".task-form__kept")).toHaveLength(0);
    click(run(changed));
    await settle();
    expect((other.start.mock.calls as unknown as unknown[][])[0]?.[0]).not.toHaveProperty("continues");
  });
});
