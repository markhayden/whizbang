// @vitest-environment happy-dom
// Picking inputs (plan mU, task B2b; frame D6.2): the picture field, the list field, the drop
// target and the binding picker in each of their states, and each on the task form: a
// picture uploaded flat or as a panorama, refused over the limit, picked from Home's library;
// a list in order; an earlier run's output, read fresh; a mask dropped; a draft sent from a
// run, and what its recorded call held that no field shows.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../api/client";
import { draftOf, localStore, saveDraft } from "../../../api/drafts";
import type { Hello, Picture, TaskField } from "../../../api/types";
import { cssUrl } from "../../../components/MaskView";
import { COPY } from "../../../copy/glossary";
import { click, expectShownAsText, HOSTILE, input, render } from "../../../test/render";
import { BackendField, ChoiceField, NumberField, picturesOf, shownText, TextField } from "../fields";
import { canvas, TaskForm, TaskMain } from "../TaskForm";
import { BindingPicker } from "./BindingPicker";
import { asClient, asked, fakeClient, idOf, settle, type Fake } from "./fake";
import { bindingsOf, headerSize, offered, toggled } from "./pick";
import { Library } from "./Library";
import { ListField, PictureField } from "./PictureInputs";
import { RunDock } from "../RunDock";
import { readinessMark } from "../form";

const PICTURE: TaskField = { name: "image", label: "Picture", kind: "picture", artifact: "image", required: true };
const LIST: TaskField = { name: "references", label: "References", kind: "pictures", artifact: "image", required: true, count: { min: 2, max: 3 } };
const MASK: TaskField = { name: "mask", label: "Mask", kind: "artifact", artifact: "mask", required: true };
const MASKS: TaskField = { ...MASK, count: { min: 1, max: 64 } };

const quiet = { client: asClient(fakeClient()), onFiles: vi.fn(), onRefused: vi.fn(), onLibrary: vi.fn() };

/** A PNG's first bytes, saying this size. */
function pngOf(width: number, height: number, name = "wide.png"): File {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  return new File([bytes], name, { type: "image/png" });
}

describe("PictureField", () => {
  it("offers a drop, the library and a file when empty, and asks a panorama's question in its place", () => {
    const onLibrary = vi.fn();
    const answer = vi.fn();
    const view = render(<PictureField {...quiet} field={PICTURE} value={undefined} pictures={{}} onLibrary={onLibrary} onClear={vi.fn()} />);
    expect(view.text()).toContain("Drop a picture here");
    click(view.all<HTMLButtonElement>("button").find((one) => one.textContent === "pick from the library")!);
    expect(onLibrary).toHaveBeenCalled();
    expect(view.get<HTMLInputElement>("input[type=file]#field-image").accept).toBe("image/png,image/jpeg");
    view.rerender(<PictureField {...quiet} field={PICTURE} value={undefined} pictures={{}} asking={{ name: "courtyard.png", width: 3840, height: 1920, answer }} onClear={vi.fn()} />);
    expect(view.text()).toContain("courtyard.png is 3840 × 1920, twice as wide as tall");
    click(view.all<HTMLButtonElement>("button").find((one) => one.textContent === "A 360° panorama")!);
    expect(answer).toHaveBeenCalledWith(true);
    view.unmount();
  });

  it("names the picture as text, never by its identity, with its size, its projection, its tag from the run and Change", () => {
    const onClear = vi.fn();
    const id = idOf("a1");
    const view = render(<PictureField {...quiet} field={PICTURE} value={id} pictures={{ [id]: { id, name: HOSTILE, width: 3840, height: 1920, projection: "equirectangular" } }} from onClear={onClear} />);
    expectShownAsText(view);
    expect(view.text()).toContain("3840 × 1920 · 360°");
    expect(view.text()).toContain("from the run");
    expect(view.text()).not.toContain("sha256:");
    click(view.all<HTMLButtonElement>("button").find((one) => one.textContent === "Change")!);
    expect(onClear).toHaveBeenCalled();
    view.rerender(<PictureField {...quiet} field={PICTURE} value={id} pictures={{}} onClear={onClear} />);
    expect(view.text()).toContain(COPY.inputs.unnamed);
    expect(view.text()).not.toContain("from the run");
    view.unmount();
  });
});

describe("ListField", () => {
  const ids = [idOf("01"), idOf("02"), idOf("03")];
  const pictures: Record<string, Picture> = { [ids[0]!]: { id: ids[0]!, name: "one.png" }, [ids[1]!]: { id: ids[1]!, name: HOSTILE }, [ids[2]!]: { id: ids[2]!, name: "three.png" } };

  it("says its count, lists in order, moves and removes, and shows each name as text", () => {
    expect(COPY.inputs.list.count(2, 1, 4)).toBe("2 of 1 to 4");
    expect(COPY.inputs.list.count(2, 2, 2)).toBe("2 of 2");
    expect(COPY.inputs.list.count(0, 1, null)).toBe("0 · at least 1");
    const onMove = vi.fn();
    const onRemove = vi.fn();
    const view = render(<ListField {...quiet} field={{ ...LIST, count: { min: 1, max: 4 } }} value={ids} pictures={pictures} onMove={onMove} onRemove={onRemove} />);
    expectShownAsText(view);
    expect(view.all(".pick-list__index").map((one) => one.textContent)).toEqual(["1", "2", "3"]);
    const up = view.all<HTMLButtonElement>("button[aria-label^='Move'][aria-label$='up']");
    expect(up[0]!.disabled).toBe(true);
    click(up[1]!);
    expect(onMove).toHaveBeenCalledWith(1, 0);
    click(view.all("button[aria-label^='Remove']")[2]!);
    expect(onRemove).toHaveBeenCalledWith(2);
    expect(view.all("input[type=file]")).toHaveLength(1);
    expect(view.text()).toContain("3 of 1 to 4");
    view.unmount();
  });

  it("hides the add row at its most, and marks a list short of its least", () => {
    const view = render(<ListField {...quiet} field={LIST} value={ids} pictures={pictures} onMove={vi.fn()} onRemove={vi.fn()} />);
    expect(view.all("input[type=file]")).toHaveLength(0);
    view.rerender(<ListField {...quiet} field={LIST} value={ids.slice(0, 1)} pictures={pictures} onMove={vi.fn()} onRemove={vi.fn()} />);
    expect(view.get("ol").getAttribute("data-short")).toBe("true");
    view.unmount();
  });
});

describe("DropTarget and the library's tiles", () => {
  it("takes PNG and JPEG files only, refuses a drop of anything else, and reads a picture's size from its header", () => {
    const files = [new File(["a"], "a.png", { type: "image/png" }), new File(["b"], "b.txt", { type: "text/plain" }), new File(["c"], "c.jpg", { type: "image/jpeg" })];
    expect(picturesOf(files).map((one) => one.name)).toEqual(["a.png", "c.jpg"]);
    const onRefused = vi.fn();
    const onFiles = vi.fn();
    const view = render(<PictureField {...quiet} field={PICTURE} value={undefined} pictures={{}} onFiles={onFiles} onRefused={onRefused} onClear={vi.fn()} />);
    const drop = new Event("drop", { bubbles: true }) as Event & { dataTransfer: unknown };
    drop.dataTransfer = { files: [files[1]] };
    act(() => {
      view.get(".pick-drop").dispatchEvent(drop);
    });
    expect(onRefused).toHaveBeenCalledWith(COPY.form.picture.notPicture);
    expect(onFiles).not.toHaveBeenCalled();
    view.unmount();
    // A JPEG's frame: its height, then its width.
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x07, 0xd0, 0x0f, 0xa0, 3, 0, 0, 0]);
    expect(headerSize(jpeg)).toEqual({ width: 4000, height: 2000 });
    expect(headerSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("draws each library tile named by its picture, as text, the field's own marked", async () => {
    const pictures = [
      { id: idOf("51"), name: HOSTILE, runs: 2, imported: false },
      { id: idOf("52"), name: "dog.png", runs: 0, imported: true },
    ];
    const fake = fakeClient([["/api/library", () => ({ pictures, more: false, counts: { all: 2, named: 2, inputs: 1, imported: 1 } })]]);
    const onPick = vi.fn();
    const view = render(<Library client={asClient(fake)} ask={{ label: "Picture", current: idOf("52"), usedIn: () => [], onPick, onClose: vi.fn() }} />);
    await settle();
    expectShownAsText(view);
    expect(view.all(".library-pick__tile").map((one) => [one.getAttribute("title"), one.getAttribute("aria-pressed")])).toEqual([
      [HOSTILE, "false"],
      ["dog.png", "true"],
    ]);
    expect(view.all(".library-pick__line").map((one) => one.textContent)).toEqual(["2 runs", "imported · not run yet"]);
    click(view.all(".library-pick__tile")[1]!);
    expect(onPick).toHaveBeenCalledWith({ id: idOf("52"), name: "dog.png", width: undefined, height: undefined });
    view.unmount();
  });
});

describe("the run button", () => {
  it("is off with its reason said below it, says its key, is busy while the plan is made, and marks every readiness", () => {
    const onRun = vi.fn();
    const view = render(<RunDock needs={[]} bound={0} why="Give Picture." mac onRun={onRun} />);
    const run = view.get<HTMLButtonElement>(".run-dock__run");
    expect(run.disabled).toBe(true);
    expect(run.getAttribute("aria-describedby")).toBe("run-dock-why");
    expect(view.get("#run-dock-why").textContent).toBe("Give Picture.");
    click(run);
    expect(onRun).not.toHaveBeenCalled();
    view.rerender(<RunDock needs={[]} bound={0} why={null} stale mac onRun={onRun} />);
    expect(view.get("section").getAttribute("aria-busy")).toBe("true");
    expect(view.get(".run-dock__key").textContent).toBe("⌘↵");
    click(view.get(".run-dock__run"));
    expect(onRun).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(readinessMark("out_of_date", 1_000_000).text).toBe("UPDATE · 1.0 MB");
    expect(readinessMark("damaged").text).toBe("DAMAGED");
    expect(readinessMark("other").text).toBe("NOT READY");
  });
});

describe("BindingPicker", () => {
  const runs = [
    { run: "r-2", action: "remove_checked", title: "Remove, checked", words: ["the rake"], pictures: ["yard.png"], result: "pass", at_ms: 1000, thumb: idOf("0a"), outputs: [{ port: "mask", type: "mask", id: idOf("02") }] },
    { run: "r-1", action: "remove_checked", title: HOSTILE, words: [], pictures: [], result: "pass", at_ms: 1000, outputs: [{ port: "mask", type: "mask", id: idOf("01") }, { port: "where", type: "location", id: idOf("0b") }] },
  ];

  it("offers only the outputs of the port's type, each told apart by what its run was asked, and calls back with one", () => {
    expect(bindingsOf(runs, "mask", 1000).map((one) => [one.id, one.asked, one.task])).toEqual([
      [idOf("02"), "the rake · yard.png", "Remove, checked"],
      [idOf("01"), undefined, HOSTILE],
    ]);
    const onPick = vi.fn();
    const view = render(<BindingPicker field={MASK} bindings={bindingsOf(runs, "mask", 1000)} value={idOf("02")} thumb={(one) => <img class="thumb" src={`blob:${one.id}`} alt="" />} onPick={onPick} />);
    expectShownAsText(view);
    expect(view.all("[role=option]")).toHaveLength(2);
    expect(view.get("[aria-selected=true]").textContent).toContain("the rake · yard.png");
    expect(view.all("img.thumb").map((one) => one.getAttribute("src"))).toEqual([`blob:${idOf("02")}`, `blob:${idOf("01")}`]);
    click(view.all(".binding__row")[1]!);
    expect(onPick).toHaveBeenCalledWith(idOf("01"));
    view.unmount();
  });

  it("takes any artifact type, says when there is none or why it could not be read, and picks a list in order", () => {
    const series: TaskField = { name: "series", kind: "artifact", artifact: "series", required: true };
    const view = render(<BindingPicker field={series} bindings={[]} value={undefined} />);
    expect(view.text()).toContain("No earlier run made a series yet.");
    view.rerender(<BindingPicker field={series} bindings={[]} value={undefined} failed="this build keeps no history" />);
    expect(view.get("[role=alert]").textContent).toBe("Earlier series outputs could not be read: this build keeps no history");
    const picked = [idOf("01"), idOf("02")];
    view.rerender(<BindingPicker field={MASKS} bindings={bindingsOf(runs, "mask", 1000)} value={picked} />);
    expect(view.get("[role=listbox]").getAttribute("aria-multiselectable")).toBe("true");
    expect(view.all(".binding__place").map((one) => one.textContent)).toEqual(["2", "1"]);
    expect(view.text()).toContain("2 picked");
    view.unmount();
    // A port's value history does not list is offered first, as given to this draft, by the name it was dropped with.
    const given = idOf("44");
    expect(offered(bindingsOf(runs, "mask", 1000), "mask", given, false, { [given]: "door.png" }).map((one) => [one.id, one.task, one.asked])).toEqual([
      [given, "given to this draft", "door.png"],
      [idOf("02"), "Remove, checked", "the rake · yard.png"],
      [idOf("01"), HOSTILE, undefined],
    ]);
    expect(offered([], "location", given, true)).toEqual([]);
    expect(toggled([idOf("01")], idOf("02"))).toEqual([idOf("01"), idOf("02")]);
    expect(toggled([idOf("01")], idOf("01"))).toBeUndefined();
  });
});

describe("the form's controls", () => {
  it("label their control, show a value as text, tag one from the run, and show a value they cannot offer as it is", () => {
    const text: TaskField = { name: "prompt", label: HOSTILE, kind: "text", purpose: HOSTILE };
    const onChange = vi.fn();
    const view = render(<TextField field={text} value={HOSTILE} from onChange={onChange} />);
    expectShownAsText(view);
    expect(view.get("label").getAttribute("for")).toBe("field-prompt");
    expect(view.get<HTMLInputElement>("input").value).toBe(HOSTILE);
    expect(view.text()).toContain("from the run");
    input(view.get<HTMLInputElement>("input"), "the blue collar");
    expect(onChange).toHaveBeenCalledWith("the blue collar");
    // Finding F11 of B2a's review: a value a draft gave that is not text is shown, as it is sent.
    view.rerender(<TextField field={text} value={12} onChange={onChange} />);
    expect(view.get<HTMLInputElement>("input").value).toBe("12");
    expect(view.text()).not.toContain("from the run");
    expect(shownText({ a: 1 })).toBe('{"a":1}');
    expect(shownText(undefined)).toBe("");
    // A number refused says why in place of what the field says, and marks the input.
    view.rerender(<NumberField field={{ name: "n", label: "Attempts", kind: "integer", min: 1, max: 5, purpose: "h" }} typed="9" error="At most 5." onChange={onChange} />);
    expect(view.get("[role=alert]").textContent).toBe("At most 5.");
    expect(view.get("input").getAttribute("aria-invalid")).toBe("true");
    expect(view.text()).toContain("1 – 5");
    // A choice not offered is shown as itself, first.
    view.rerender(<ChoiceField field={{ name: "use_case", kind: "choice", choices: ["remove", "edit"] }} value="custom" onChange={onChange} />);
    expect(view.get<HTMLSelectElement>("select").value).toBe("custom");
    expect(view.all("option").map((one) => one.textContent)).toEqual(["custom", "remove", "edit"]);
    view.unmount();
  });

  it("marks each backend's readiness, lets one that is not ready be picked, and shows a backend the choices lack as it is", () => {
    const onChange = vi.fn();
    const field: TaskField = { name: "judge", label: "Judge", kind: "backend", capability: "judge" };
    const choices = [
      { value: "gemini", label: "Gemini 3.8 Flash", readiness: "ready" as const },
      { value: "haiku", label: HOSTILE, readiness: "no_key" as const, why: "the env file names no key" },
      { value: "sam3", label: "SAM 3 · local", readiness: "not_installed" as const, size: 3_400_000_000 },
    ];
    const view = render(<BackendField field={field} choices={choices} value="gemini" onChange={onChange} />);
    click(view.get("#field-judge"));
    expectShownAsText(view);
    expect(view.all(".task-choices__row .task-choice__mark").map((one) => one.textContent)).toEqual(["READY", "NO KEY", "GET · 3.4 GB"]);
    // Each readiness in its tone: ready pass, no key lacquer, not installed volt.
    expect(view.all(".task-choices__row .task-choice__mark").map((one) => one.className.replace("task-choice__mark ", ""))).toEqual(["task-mark--pass", "task-mark--lacquer", "task-mark--volt"]);
    expect([readinessMark("ready").tone, readinessMark("no_key").tone, readinessMark("not_installed", 1).tone]).toEqual(["pass", "lacquer", "volt"]);
    expect(view.all(".task-choices__row--on")).toHaveLength(1);
    expect(view.all(".task-choices__row")[1]!.getAttribute("title")).toBe("the env file names no key");
    const radio = view.all<HTMLInputElement>("input[type=radio]")[1]!;
    expect(radio.disabled).toBe(false);
    act(() => {
      radio.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith("haiku");
    // Finding F11 of B2a's review: a draft's backend this config lacks is shown, not choices[0].
    view.rerender(<BackendField field={field} choices={choices} value="gone-judge" onChange={onChange} />);
    expect(view.get("#field-judge .task-choice__name").textContent).toBe("gone-judge");
    expect(view.get("#field-judge .task-choice__mark").textContent).toBe("NOT READY");
    view.unmount();
  });

  it("escapes an address before the mask view puts it in its CSS", () => {
    expect(cssUrl("blob:http://127.0.0.1/abc")).toBe('url("blob:http://127.0.0.1/abc")');
    expect(cssUrl('x") ; background: url("evil')).toBe('url("x\\22 ) ; background: url(\\22 evil")');
    expect(cssUrl("a\\b\nc")).toBe('url("a\\5c b\\a c")');
  });
});

// The form, with every way a picture or an output is given.
const HELLO: Hello = {
  version: "0.1.0",
  kits: [
    {
      id: "rascal",
      name: "Rascal",
      tasks: [
        { name: "protect", title: "Protect a first edit", kind: "recipe", fields: [{ ...PICTURE }, { ...MASK }] },
        { name: "select", title: "Select", kind: "primitive", fields: [{ ...MASKS }, { name: "exclude", kind: "text" }, { name: "use_case", kind: "choice", choices: ["remove", "edit"], default: "remove" }] },
        { name: "close", title: "Close", kind: "primitive", fields: [{ ...MASK }, { name: "radius_px", kind: "number" }] },
        { name: "remove_prompt", title: "Remove what you name", kind: "recipe", fields: [{ ...PICTURE }, { name: "prompt", kind: "text", required: true }, { name: "filler", kind: "backend", capability: "fill" }] },
      ],
    },
    {
      id: "squint",
      name: "Squint",
      tasks: [
        {
          name: "source-fidelity",
          title: "Check an edit",
          kind: "recipe",
          fields: [
            { name: "candidate", label: "Edit", kind: "picture", artifact: "image", required: true },
            { name: "source", label: "Original", kind: "picture", artifact: "image", required: true },
            { name: "brief", label: "What was asked", kind: "text" },
          ],
        },
        { name: "reference-consistency", title: "References", kind: "recipe", fields: [{ ...LIST }] },
      ],
    },
  ],
  backends: [{ capability: "fill", name: "cloud-fill", ready: true, default: true }],
};

const shown: Array<ReturnType<typeof render>> = [];
function form(fake: Fake, task: string, kit = "rascal", go = vi.fn()) {
  const view = render(
    <div>
      <TaskForm hello={HELLO} client={asClient(fake)} kit={kit} task={task} go={go} now={() => 2_000_000} prepareDelay={0} />
      <TaskMain client={asClient(fake)} />
    </div>,
  );
  shown.push(view);
  return view;
}
const lastPrepared = (fake: Fake) => fake.prepare.mock.calls.at(-1)?.[1];
const button = (view: ReturnType<typeof render>, words: string) => view.all<HTMLButtonElement>("button").find((one) => one.textContent === words)!;

async function choose(view: ReturnType<typeof render>, field: string, files: File[]) {
  const chooser = view.get<HTMLInputElement>(`input[type=file]#field-${field}`);
  Object.defineProperty(chooser, "files", { value: files, configurable: true });
  await act(async () => {
    chooser.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  for (const view of shown.splice(0)) if (view.root.isConnected) view.unmount();
  vi.useRealTimers();
});

describe("picking inputs on the task form", () => {
  it("refuses a picture over the limit before sending it, asks a 2:1 picture's projection and sends the answer, and holds Run while uploading", async () => {
    const fake = fakeClient();
    let answer: (value: unknown) => void = () => undefined;
    fake.upload.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const view = form(fake, "protect");
    await choose(view, "image", [pngOf(9000, 7000, "aerial.png")]);
    expect(view.get(".task-field[data-field=image] [role=alert]").textContent).toBe("aerial.png is 9000 × 7000, 63 million pixels. The most whizbang takes is 50 million. Make it smaller first, then give it again.");
    expect(fake.upload).not.toHaveBeenCalled();
    await choose(view, "image", [pngOf(3840, 1920, "courtyard.png")]);
    expect(fake.upload).not.toHaveBeenCalled();
    expect(view.text()).toContain("courtyard.png is 3840 × 1920, twice as wide as tall");
    click(button(view, "A 360° panorama"));
    await settle();
    expect(fake.upload).toHaveBeenCalledWith("/api/pictures?name=courtyard.png&projection=equirectangular", expect.any(File));
    expect(view.get(".run-dock__said").textContent).toBe("Uploading…");
    await act(async () => answer({ id: idOf("c1"), name: "courtyard.png", width: 3840, height: 1920, projection: "equirectangular" }));
    await settle();
    expect(view.text()).toContain("3840 × 1920 · 360°");
    // A picture of any other shape is sent as it is, and the host decides.
    click(button(view, "Change"));
    await settle();
    await choose(view, "image", [pngOf(640, 480, "porch.png")]);
    expect(fake.upload).toHaveBeenLastCalledWith("/api/pictures?name=porch.png", expect.any(File));
  });

  it("takes one file of two dropped on a picture field, and holds a list to its most however many gives are on their way", async () => {
    const fake = fakeClient();
    let made = 0;
    const answers: Array<() => void> = [];
    fake.upload.mockImplementation(() => {
      const id = idOf((10 + (made += 1)).toString(16).padStart(2, "0"));
      return new Promise((resolve) => answers.push(() => resolve({ id, name: `${id.slice(-4)}.png`, width: 64, height: 64 })));
    });
    const view = form(fake, "protect");
    await settle();
    const drop = new Event("drop", { bubbles: true }) as Event & { dataTransfer: unknown };
    drop.dataTransfer = { files: [pngOf(64, 48, "one.png"), pngOf(64, 48, "two.png")] };
    act(() => {
      view.get(".task-field[data-field=image] .pick-drop").dispatchEvent(drop);
    });
    await settle();
    expect(fake.upload).toHaveBeenCalledTimes(1);
    expect(fake.upload).toHaveBeenLastCalledWith("/api/pictures?name=one.png", expect.any(File));
    await act(async () => answers.shift()!());
    await settle();
    expect(view.all(".task-field[data-field=image] .task-picture__set")).toHaveLength(1);
    view.unmount();
    // A list of at most 3: three given, and two more given before the three come back.
    const list = form(fake, "reference-consistency", "squint");
    await settle();
    await choose(list, "references", [pngOf(64, 48, "a.png"), pngOf(64, 48, "b.png"), pngOf(64, 48, "c.png")]);
    expect(list.all("input[type=file]#field-references")).toHaveLength(1);
    await choose(list, "references", [pngOf(64, 48, "d.png"), pngOf(64, 48, "e.png")]);
    expect(fake.upload).toHaveBeenCalledTimes(4);
    await act(async () => {
      for (const one of answers.splice(0)) one();
    });
    await settle();
    expect(list.all(".pick-list__row")).toHaveLength(3);
    expect(list.text()).toContain("3 of 2 to 3");
  });

  it("lists Home's library in a picture field over the canvas, a page at a time, names where a picture is given already, and fills the field", async () => {
    const [porch, yard] = [idOf("61"), idOf("62")];
    const counts = { all: 2, named: 1, inputs: 1, imported: 1 };
    const fake = fakeClient([
      ["/api/library", (path) => (path.includes("after=") ? { pictures: [{ id: yard, name: null, runs: 0, imported: true }], more: false, counts } : { pictures: [{ id: porch, name: "porch.png", runs: 1, imported: false }], more: true, counts })],
    ]);
    saveDraft(localStore(), { kit: "squint", task: "source-fidelity", values: { source: porch }, pictures: { [porch]: { id: porch, name: "porch.png" } }, at: 1 });
    const view = form(fake, "source-fidelity", "squint");
    await settle();
    click(button(view, "pick from the library"));
    await settle();
    expect(asked(fake)).toContain("/api/library?show=all&limit=24");
    const library = view.get("[aria-label='Pick the Edit']");
    expect(library.textContent).toContain("2 pictures");
    expect(view.all(".library-pick__tile").map((tile) => tile.getAttribute("title"))).toEqual(["porch.png"]);
    expect(view.get(".library-pick__used").textContent).toBe("in Original");
    click(button(view, "More pictures"));
    await settle();
    expect(asked(fake).at(-1)).toBe(`/api/library?show=all&limit=24&after=${encodeURIComponent(porch)}`);
    expect(view.all(".library-pick__tile")).toHaveLength(2);
    expect(view.all<HTMLButtonElement>("button").some((one) => one.textContent === "More pictures")).toBe(false);
    click(view.all(".library-pick__tile")[1]!);
    await settle();
    expect(view.all(".library-pick")).toHaveLength(0);
    expect(lastPrepared(fake)).toEqual({ candidate: yard, source: porch });
  });

  it("sends a list in the order shown, as it is moved and taken from, and Run says a list short of its least", async () => {
    const ids = [idOf("01"), idOf("02"), idOf("03")];
    saveDraft(localStore(), { kit: "squint", task: "reference-consistency", values: { references: ids.slice(0, 1) }, pictures: Object.fromEntries(ids.map((id, at) => [id, { id, name: `${at + 1}.png` }])), at: 1 });
    const fake = fakeClient();
    const view = form(fake, "reference-consistency", "squint");
    await settle();
    expect(view.get(".run-dock__said").textContent).toBe("Add at least 1 more to References.");
    expect(fake.prepare).not.toHaveBeenCalled();
    view.unmount();
    saveDraft(localStore(), { kit: "squint", task: "reference-consistency", values: { references: ids }, pictures: Object.fromEntries(ids.map((id, at) => [id, { id, name: `${at + 1}.png` }])), at: 1 });
    const again = form(fake, "reference-consistency", "squint");
    await settle();
    click(again.get("button[aria-label='Move 3.png up']"));
    await settle();
    expect(lastPrepared(fake)).toEqual({ references: [ids[0], ids[2], ids[1]] });
    click(again.get("button[aria-label='Remove 1.png']"));
    await settle();
    expect(lastPrepared(fake)).toEqual({ references: [ids[2], ids[1]] });
  });

  it("offers a mask port the store's masks, a page at a time, and binds one picked", async () => {
    const mask = idOf("11");
    const ran = { run: "r-last", action: "remove_prompt", title: "Remove what you name", words: ["the hose"], result: "done", at_ms: 1_000_000, thumb: idOf("33"), outputs: [{ port: "result", type: "image", id: idOf("22") }, { port: "mask", type: "mask", id: mask }] };
    const fake = fakeClient([["/api/runs?output=mask", (path) => ({ runs: [path.includes("before=") ? { ...ran, run: "r-older", outputs: [{ port: "mask", type: "mask", id: idOf("12") }] } : ran], more: !path.includes("before=") })]]);
    saveDraft(localStore(), { kit: "rascal", task: "protect", values: { image: idOf("33") }, pictures: { [idOf("33")]: { id: idOf("33"), name: "porch.png", width: 64, height: 48 } }, at: 1 });
    const view = form(fake, "protect");
    await settle();
    expect(asked(fake)).toContain("/api/runs?output=mask&limit=20");
    const option = view.get(".task-field[data-field=mask] [role=option]");
    expect(option.textContent).toContain("the hose");
    expect(option.textContent).toContain("Remove what you name · r-last");
    click(button(view, "More"));
    await settle();
    expect(asked(fake).at(-1)).toBe("/api/runs?output=mask&limit=20&before=r-last");
    expect(view.all(".task-field[data-field=mask] [role=option]")).toHaveLength(2);
    click(view.get(".task-field[data-field=mask] .binding__row"));
    await settle();
    expect(lastPrepared(fake)).toEqual({ image: idOf("33"), mask });
    expect(view.get(".task-field[data-field=mask] [aria-selected=true]").textContent).toContain("r-last");
  });

  it("sends a port that takes a list the masks picked, in order, as a list, with the exclude typed, and a draft's one mask as a list", async () => {
    const [first, second] = [idOf("77"), idOf("88")];
    const out = (run: string, id: string) => ({ run, action: "segment", title: "Segment", result: "done", at_ms: 1_000_000, outputs: [{ port: "mask", type: "mask", id }] });
    const fake = fakeClient([["/api/runs?output=mask", () => ({ runs: [out("r-2", second), out("r-1", first)], more: false })]]);
    const view = form(fake, "select");
    await settle();
    const row = (run: string) => view.all(".binding__row").find((one) => one.textContent!.includes(run))!;
    click(row("r-1"));
    await settle();
    expect(lastPrepared(fake)).toEqual({ mask: [first], use_case: "remove" });
    click(row("r-2"));
    await settle();
    expect(lastPrepared(fake)).toEqual({ mask: [first, second], use_case: "remove" });
    expect(view.all(".binding__place").map((one) => one.textContent)).toEqual(["2", "1"]);
    input(view.get<HTMLInputElement>("#field-exclude"), "200 800 320 990");
    await settle();
    expect(lastPrepared(fake)).toEqual({ mask: [first, second], exclude: "200 800 320 990", use_case: "remove" });
    click(row("r-1"));
    await settle();
    expect(lastPrepared(fake)).toEqual({ mask: [second], exclude: "200 800 320 990", use_case: "remove" });
    click(row("r-2"));
    await settle();
    expect(view.get(".run-dock__said").textContent).toBe("Give Mask.");
    view.unmount();
    // A draft gave the list port one mask alone: it is sent as a list, and shown picked, as given to this draft.
    saveDraft(localStore(), { kit: "rascal", task: "select", values: { mask: idOf("99") }, pictures: {}, at: 1 });
    const fresh = fakeClient();
    const again = form(fresh, "select");
    await settle();
    expect(lastPrepared(fresh)).toEqual({ mask: [idOf("99")], use_case: "remove" });
    expect(again.get(".task-field[data-field=mask] [role=option]").getAttribute("aria-selected")).toBe("true");
    expect(again.get(".task-field[data-field=mask] [role=option]").textContent).toContain("given to this draft");
    expect(again.get(".binding__place").textContent).toBe("1");
  });

  it("reads the outputs again on the first look at the runs going, once a run going ends, and when a run settles, keeping the newest read", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const mask = idOf("66");
    let ended = false;
    const answers: Array<(value: unknown) => void> = [];
    const fake = fakeClient([["/api/runs?output=mask", () => new Promise((resolve) => answers.push(resolve))]]);
    let going = [{ run: "r-going", action: "remove_prompt", started_ms: 1, state: "running" }];
    fake.openRuns.mockImplementation(() => Promise.resolve(going));
    const view = form(fake, "close");
    await settle();
    // The first read, and the first look's: the newer answers first, the older after it, and the newer is kept.
    expect(answers).toHaveLength(2);
    const listed = (words: string) => ({ runs: [{ run: "r-just", action: "close", title: "Close", words: [words], result: "done", at_ms: 1_000_000, outputs: [{ port: "mask", type: "mask", id: mask }] }], more: false });
    await act(async () => answers[1]!(listed("newer")));
    await act(async () => answers[0]!(listed("older")));
    await settle();
    expect(view.all("[role=option]").map((one) => one.textContent)).toEqual([expect.stringContaining("newer")]);
    // The run going ends: read again at the next look.
    ended = true;
    going = [];
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    await settle();
    expect(ended && answers).toHaveLength(3);
    fake.settle();
    await settle();
    expect(answers).toHaveLength(4);
    await act(async () => answers[3]!(listed("after it ended")));
    await settle();
    expect(view.get("[role=option]").textContent).toContain("after it ended");
    // Why history could not be read, in place of an empty list.
    fake.request.mockImplementation(() => Promise.reject(new ApiError(501, "this build keeps no history")));
    fake.settle();
    await settle();
    expect(view.get(".task-field[data-field=mask] [role=alert]").textContent).toBe("Earlier mask outputs could not be read: this build keeps no history");
    expect(view.text()).not.toContain("No earlier run made a mask yet");
  });

  it("keeps a grey mask dropped on the mask field on the picture shown, names it as text, and binds it", async () => {
    const picture = idOf("33");
    const dropped = idOf("d0");
    const fake = fakeClient();
    fake.upload.mockImplementation(() => Promise.resolve({ id: dropped, type: "mask", onto: picture, name: HOSTILE, width: 64, height: 48 }));
    const drop = (view: ReturnType<typeof render>) => {
      const event = new Event("drop", { bubbles: true }) as Event & { dataTransfer: unknown };
      event.dataTransfer = { files: [new File(["m"], "door mask.png", { type: "image/png" })] };
      act(() => {
        view.get(".task-field[data-field=mask]").dispatchEvent(event);
      });
    };
    const empty = form(fake, "protect");
    await settle();
    drop(empty);
    await settle();
    expect(empty.get(".task-field[data-field=mask] [role=alert]").textContent).toBe(COPY.inputs.binding.noPicture);
    expect(fake.upload).not.toHaveBeenCalled();
    empty.unmount();
    saveDraft(localStore(), { kit: "rascal", task: "protect", values: { image: picture }, pictures: { [picture]: { id: picture, name: "porch.png", width: 64, height: 48 } }, at: 1 });
    const view = form(fake, "protect");
    await settle();
    drop(view);
    await settle();
    expect(fake.upload).toHaveBeenCalledWith(`/api/masks?onto=${encodeURIComponent(picture)}&name=door%20mask.png`, expect.any(File));
    expect(lastPrepared(fake)).toEqual({ image: picture, mask: dropped });
    expectShownAsText(view);
    expect(view.get("[aria-selected=true]").textContent).toContain("given to this draft");
  });

  it("opens a task that takes a mask and no picture on the mask given, drawn over its picture by the host", async () => {
    const mask = idOf("66");
    saveDraft(localStore(), { kit: "rascal", task: "close", values: { mask }, pictures: {}, at: 1 });
    const fake = fakeClient();
    const view = form(fake, "close");
    await settle();
    expect(fake.blobUrl).toHaveBeenCalledWith(`/api/artifacts/${mask}/overlay`, expect.anything());
    expect(view.get(".task-canvas img").getAttribute("alt")).toBe("The mask this draft is given, over its picture.");
    expect(view.text()).not.toContain(COPY.form.canvas.title);
  });

  it("says a sent draft's run and goes back to it, tags each field it filled until changed, and sends a check's job until the brief changes", async () => {
    const [candidate, source] = [idOf("71"), idOf("72")];
    const step = { bundle: idOf("73"), step: 1 };
    saveDraft(localStore(), {
      kit: "squint",
      task: "source-fidelity",
      values: { candidate, source, brief: "the words" },
      pictures: { [candidate]: { id: candidate, name: "edited" }, [source]: { id: source, name: "original" } },
      at: 1,
      sent: { run: "r-sent", kit: "rascal", title: HOSTILE, at: 2_000_000 - 25 * 60_000, fields: ["candidate", "brief"], jobOf: step },
      kept: { until: "judge" },
    });
    const go = vi.fn();
    const fake = fakeClient();
    const view = form(fake, "source-fidelity", "squint", go);
    await settle();
    expectShownAsText(view);
    expect(view.get(".sent-from").textContent).toContain("25m ago");
    expect(lastPrepared(fake)).toEqual({ until: "judge", candidate, source, job_of: step });
    expect(view.text()).toContain("sent as it was: until.");
    expect(view.all(".pick-from")).toHaveLength(2);
    expect(view.text()).toContain("requirements and all");
    input(view.get<HTMLInputElement>("#field-brief"), "other words");
    await settle();
    expect(lastPrepared(fake)).toEqual({ until: "judge", candidate, source, brief: "other words" });
    expect(view.all(".pick-from")).toHaveLength(1);
    expect(view.text()).not.toContain("requirements and all");
    click(view.get(".sent-from__back"));
    expect(go).toHaveBeenCalledWith("#/run/r-sent");
  });

  it("lets go of a run from a step once a picture changes, and keeps the settings, in the draft too", async () => {
    const [candidate, source] = [idOf("81"), idOf("82")];
    const kept = { set: "judge.second_look=on", from: "judge", from_details_measured: idOf("83") };
    saveDraft(localStore(), { kit: "squint", task: "source-fidelity", values: { candidate, source }, pictures: {}, at: 1, kept });
    const fake = fakeClient();
    const view = form(fake, "source-fidelity", "squint");
    await settle();
    expect(lastPrepared(fake)).toEqual({ ...kept, candidate, source });
    expect(view.text()).toContain("sent as it was: set, from, from_details_measured.");
    expect(view.text()).toContain("settings stay");
    input(view.get<HTMLInputElement>("#field-brief"), "the words");
    await settle();
    expect(lastPrepared(fake)).toEqual({ ...kept, candidate, source, brief: "the words" });
    // The picture changed: `from` and every `from_*` go, `set` stays.
    click(view.get(".task-field[data-field=candidate] .pick-link"));
    await settle();
    expect(view.text()).toContain("sent as it was: set.");
    fake.upload.mockImplementation(() => Promise.resolve({ id: idOf("84"), name: "new.png", width: 64, height: 64 }));
    await choose(view, "candidate", [new File(["x"], "new.png", { type: "image/png" })]);
    expect(lastPrepared(fake)).toEqual({ set: kept.set, candidate: idOf("84"), source, brief: "the words" });
    expect(draftOf(localStore(), "source-fidelity")?.kept).toEqual({ set: kept.set });
  });

  it("shows and sends a draft's backend this config lacks as it is, never the first choice", async () => {
    saveDraft(localStore(), { kit: "rascal", task: "remove_prompt", values: { image: idOf("33"), prompt: "the hose", filler: "gone-fill" }, pictures: {}, at: 1 });
    const fake = fakeClient();
    const view = form(fake, "remove_prompt");
    await settle();
    expect(lastPrepared(fake)).toEqual({ image: idOf("33"), prompt: "the hose", filler: "gone-fill" });
    expect(view.get("#field-filler .task-choice__name").textContent).toBe("gone-fill");
    expect(canvas.get().id).toBe(idOf("33"));
  });
});

