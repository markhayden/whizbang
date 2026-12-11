// @vitest-environment happy-dom
// Bundles and chains (plan mU, task B9a; frames D3.6, D3.9): a run's bundle said about in size
// before it is written and exactly once it is; a file read for what it says it holds before
// anything is sent; a chain's links in words; a step's draft and the chain's place kept in
// the browser's storage. Carried from ui/src/bundles.test.tsx, "bundles and chains". And a
// chain's picks and its last step compared with the run recorded (plan mU, task P1).
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "preact/test-utils";
import type { Client } from "../../api/client";
import { click, expectShownAsText, HOSTILE, render } from "../../test/render";
import { ChainCard } from "../chain/ChainCard";
import { BundleDialog } from "./BundleDialog";
import { Bundles } from "./Bundles";
import {
  CHAINS_KEY,
  CHAIN_LIMIT,
  callOfStep,
  chainFileName,
  chainOf,
  chainOfDraft,
  chainOfRun,
  draftOfStep,
  keepStepRun,
  linksOf,
  pickInChain,
  previewOf,
  recordedRunOf,
  readChains,
  saveChain,
  stepStates,
  withRun,
  type BundleSummary,
  type OpenedStep,
} from "./bundling";

const DIGEST = `sha256:${"d".repeat(64)}`;
const PICTURE = `sha256:${"a".repeat(64)}`;
const MADE = `sha256:${"b".repeat(64)}`;
const WAS = `sha256:${"c".repeat(64)}`;

const settle = async () => {
  await act(async () => undefined);
  await act(async () => undefined);
};

/** A store in memory, as the browser's storage answers. */
function memory(): Storage {
  const held = new Map<string, string>();
  return { getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: string) => void held.set(key, value) } as Storage;
}

/** A tar whose first member is `name`, holding `body`. */
function tarOf(name: string, body: string): Uint8Array<ArrayBuffer> {
  const bytes = new TextEncoder().encode(body);
  const out = new Uint8Array(512 + Math.ceil(bytes.length / 512) * 512);
  out.set(new TextEncoder().encode(name), 0);
  out.set(new TextEncoder().encode(bytes.length.toString(8).padStart(11, "0")), 124);
  out.set(bytes, 512);
  return out;
}

const CHAIN: BundleSummary = {
  digest: DIGEST,
  steps: [
    { step: 0, run: "r-1", action: "remove_prompt", title: "Remove what you name", version: "1", runs: 3, replayable: true, why: null, inputs: [{ port: "image", place: 0, artifact: PICTURE, from: null }] },
    { step: 1, run: "r-2", action: "source-fidelity", title: HOSTILE, version: "1", runs: 1, replayable: false, why: "its judge is not here", inputs: [{ port: "candidate", place: 0, artifact: null, from: { step: 0, port: "image", place: 0 } }] },
  ],
  holds: { records: 4, files: 6 },
  withheld: [],
};

const OPENED: OpenedStep = {
  task: "source-fidelity",
  kit: "squint",
  values: { source: PICTURE, candidate: MADE, brief: "the recorded brief" },
  step: { index: 1, of: 2, run: "r-2", action: "source-fidelity", title: "Check an edit" },
  bindings: [{ port: "candidate", place: 0, from: { step: 0, port: "image", place: 0 }, run: "r-9", now: MADE, recorded: WAS, differs: true }],
  stopped: null,
  bundle: DIGEST,
  job_of: { bundle: DIGEST, step: 1 },
  kept: { set: "grow.px=4" },
};

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("bundles and chains", () => {
  it("says a run's bundle's size about before it is written, and exactly once it is", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
    const client = {
      request: vi.fn(() => Promise.resolve({ run: "r-1", action: "remove_prompt", about_bytes: 28_500_000, runs: 3, inputs: 2, pictures: 1, outputs: 2, masks: 1 })),
      bytes: vi.fn(() => Promise.resolve(new Blob([new Uint8Array(7100)]))),
    } as unknown as Client;
    const view = render(<BundleDialog client={client} run="r-1" onClose={() => undefined} />);
    await settle();
    expect(client.request).toHaveBeenCalledWith("GET", "/api/runs/r-1/bundle/about");
    expect(view.get(".bundle-dialog__line").textContent).toBe("about 28.5 MB · 3 runs · 1 picture given · 2 outputs");
    expect(view.text()).toContain("no keys, tokens or endpoints");
    click(view.get(".bundle-dialog__foot .button--main"));
    await settle();
    expect(client.bytes).toHaveBeenCalledWith("/api/runs/r-1/bundle");
    expect(view.get(".bundle-dialog__line").textContent).toBe("Written: r-1.whizbang-bundle, 7.1 KB. Take it into another playground on its Bundles page.");
    expect(view.all(".bundle-dialog__foot .button--main")).toHaveLength(0);
    view.unmount();
  });

  it("reads what a file says it holds before anything is sent, and refuses one that is no bundle", async () => {
    const manifest = JSON.stringify({ bundle: 1, whizbang: "0.1.0", steps: [{ run: "r-1", action: HOSTILE, inputs: [] }, { run: "r-2", action: "check", inputs: [{ port: "candidate", from: { step: 0 } }] }], artifacts: [{}, {}, {}], withheld: [{}] });
    const said = previewOf(tarOf("bundle.json", manifest), "chain.whizbang-bundle", 9000);
    expect(said).toEqual({ name: "chain.whizbang-bundle", size: 9000, whizbang: "0.1.0", steps: [{ action: HOSTILE, version: null, links: 0 }, { action: "check", version: null, links: 1 }], files: 3, withheld: 1 });
    expect(previewOf(tarOf("runs/r-1/record", "{}"), "x.tar", 900)).toEqual({ refused: expect.stringContaining("does not start with a bundle's manifest") });
    expect(previewOf(tarOf("bundle.json", "{not json"), "x.tar", 900)).toEqual({ refused: "This bundle's manifest cannot be read." });
    expect(previewOf(new Uint8Array(10), "x.tar", 10)).toEqual({ refused: "This file is too short to be a bundle." });
    expect(previewOf(tarOf("bundle.json", manifest), "big", 300 * 1024 * 1024)).toEqual({ refused: expect.stringContaining("256 MiB") });

    // On the page: dropped, it is shown as text, and sent only once Import is pressed.
    const upload = vi.fn(() => Promise.resolve({ ...CHAIN, imported: true }));
    const client = { request: vi.fn(() => Promise.resolve({ bundles: [] })), upload, blobUrl: vi.fn(() => new Promise(() => undefined)) } as unknown as Client;
    const go = vi.fn();
    const view = render(<Bundles client={client} go={go} />);
    await settle();
    const file = new File([tarOf("bundle.json", manifest)], "chain.whizbang-bundle");
    const input = view.get<HTMLInputElement>(".drop input[type=file]");
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    act(() => void input.dispatchEvent(new Event("change", { bubbles: true })));
    await vi.waitFor(() => expect(view.all(".bundles-card--preview")).toHaveLength(1));
    expectShownAsText(view);
    expect(view.text()).toContain("2 · check · takes 1 earlier output");
    expect(upload).not.toHaveBeenCalled();
    click(view.get(".bundles-card--preview .button--main"));
    await settle();
    expect(upload).toHaveBeenCalledWith("/api/bundles", expect.any(Blob));
    expect(go).toHaveBeenCalledWith(`#/bundles/${DIGEST}`);
    view.unmount();
  });

  it("lists and shows a bundle's steps and links, its words as text", async () => {
    const client = {
      request: vi.fn((_: string, path: string) => Promise.resolve(path === "/api/bundles" ? { bundles: [CHAIN] } : CHAIN)),
      blobUrl: vi.fn(() => new Promise(() => undefined)),
    } as unknown as Client;
    const go = vi.fn();
    const view = render(<Bundles client={client} digest={DIGEST} go={go} />);
    await settle();
    expect(linksOf(CHAIN)).toEqual(["1's image → 2's candidate"]);
    expect(view.all(".bundles-list__row")).toHaveLength(1);
    expect(view.get(".bundle-row__name").textContent).toBe("A chain of 2 steps");
    expect(view.get(".bundle-row__line").textContent).toBe("Remove what you name · 4 runs, 2 steps · 6 files · nothing withheld");
    const shown = view.get(".bundles-card--shown");
    expect(shown.textContent).toContain("step 1 replays offline");
    expect(shown.textContent).toContain("step 2: its judge is not here");
    expect(shown.textContent).toContain("↳ link: 1's image → 2's candidate");
    expectShownAsText(view);
    // Replay keeps the chain's place and opens the chain.
    vi.spyOn(Date, "now").mockReturnValue(5);
    click(view.get(".bundles-card--shown .button--main"));
    expect(go).toHaveBeenCalledWith(`#/chain/${DIGEST}`);
    expect(chainOf(localStorage, DIGEST)).toEqual({ digest: DIGEST, steps: 2, runs: [], stopped: false, at: 5, titles: ["Remove what you name", HOSTILE] });
    view.unmount();
  });

  it("opens a step as a draft its form runs as that step, and keeps the chain's place", () => {
    const draft = draftOfStep(OPENED, DIGEST, 7, ["Remove what you name", "Check an edit"]);
    expect(draft).toMatchObject({ kit: "squint", task: "source-fidelity", at: 7, jobOf: { bundle: DIGEST, step: 1 }, kept: { set: "grow.px=4" } });
    expect(draft.pictures[MADE]?.name).toBe("step 1's image · sha256:…bbbbbb");
    expect(draft.pictures[PICTURE]?.name).toMatch(/^from the bundle · /);
    expect(chainOfDraft(draft)).toEqual({ digest: DIGEST, step: 1, of: 2, bindings: [{ port: "candidate", from: { step: 0, port: "image" }, run: "r-9", now: MADE, recorded: WAS, differs: true }], titles: ["Remove what you name", "Check an edit"] });
    expect(chainOfDraft({ chain: { digest: "../x", step: 0, of: 1 } })).toBeNull();
    // Left as it is, the step's call is the recorded one: its job, not its brief.
    expect(callOfStep(OPENED)).toEqual({ set: "grow.px=4", source: PICTURE, candidate: MADE, job_of: { bundle: DIGEST, step: 1 } });

    const store = memory();
    const place = { digest: DIGEST, steps: 3, runs: [], stopped: false, at: 1 };
    expect(stepStates(place, false)).toEqual(["review", "waiting", "waiting"]);
    const one = withRun(place, 0, "r-a", 2);
    expect(stepStates(one, false)).toEqual(["ended", "review", "waiting"]);
    expect(stepStates(one, true)).toEqual(["ended", "blocked", "waiting"]);
    expect(stepStates({ ...one, stopped: true }, false)).toEqual(["ended", "stopped", "stopped"]);
    saveChain(store, one);
    keepStepRun(store, { digest: DIGEST, step: 1, of: 3, bindings: [] }, "r-b", 3);
    expect(chainOfRun(store, "r-b")).toEqual({ place: { digest: DIGEST, steps: 3, runs: ["r-a", "r-b"], stopped: false, at: 3 }, step: 1 });
    // A place whose run is no run's id, or whose digest is none, is not read.
    store.setItem(CHAINS_KEY, JSON.stringify([{ digest: DIGEST, steps: 1, runs: ["../etc"] }, { digest: "x", steps: 1, runs: [] }, "junk"]));
    expect(readChains(store)).toEqual([]);
    // Nor one longer than a chain can be, or with no step.
    store.setItem(CHAINS_KEY, JSON.stringify([{ digest: DIGEST, steps: 17, runs: [] }, { digest: DIGEST, steps: 0, runs: [] }, { digest: DIGEST, steps: 2, runs: Array(17).fill(null) }, { digest: DIGEST, steps: 1.5, runs: [] }]));
    expect(readChains(store)).toEqual([]);
    store.setItem(CHAINS_KEY, JSON.stringify([{ digest: DIGEST, steps: 16, runs: [] }]));
    expect(readChains(store)).toHaveLength(1);
    store.setItem(CHAINS_KEY, "{");
    expect(readChains(store)).toEqual([]);
  });

  it("picks a chain's runs in the order pressed, up to the limit, and names its file by the first", () => {
    expect(pickInChain([], "r-1")).toEqual(["r-1"]);
    expect(pickInChain(["r-1"], "r-2")).toEqual(["r-1", "r-2"]);
    // Pressed again, a pick leaves and the others keep their order.
    expect(pickInChain(["r-1", "r-2", "r-3"], "r-2")).toEqual(["r-1", "r-3"]);
    const full = Array.from({ length: CHAIN_LIMIT }, (_, at) => `r-${at}`);
    expect(pickInChain(full, "r-new")).toEqual(full);
    expect(pickInChain(full, "r-0")).toHaveLength(CHAIN_LIMIT - 1);
    expect(chainFileName(["r-1", "r-2"])).toBe("chain-r-1.whizbang-bundle");
    expect(chainFileName([])).toBe("chain-runs.whizbang-bundle");
  });

  it("offers Compare last step on a finished chain only when this store holds the run the bundle recorded", async () => {
    const held = new Set(["r-2"]);
    const request = vi.fn((_: string, path: string) => {
      if (path === `/api/bundles/${DIGEST}`) return Promise.resolve(CHAIN);
      const run = /^\/api\/runs\/([^/]+)\/record$/.exec(path)?.[1];
      return run && held.has(run) ? Promise.resolve({ run }) : Promise.reject(new Error("no such run"));
    });
    const client = { request } as unknown as Client;
    expect(await recordedRunOf(client, DIGEST, 1)).toBe("r-2");
    expect(await recordedRunOf(client, DIGEST, 0)).toBeNull();
    expect(await recordedRunOf(client, DIGEST, 5)).toBeNull();
    saveChain(localStorage, { digest: DIGEST, steps: 2, runs: ["r-8", "r-9"], stopped: false, at: 1 });
    const view = render(<ChainCard client={client} run="r-9" />);
    await settle();
    await settle();
    expect(view.get(".chain-card__title").textContent).toBe("Chain done");
    const compare = view.all<HTMLAnchorElement>(".chain-card__buttons a").find((one) => one.textContent === "Compare last step");
    expect(compare?.getAttribute("href")).toBe("#/compare/r-2/r-9");
    view.unmount();
    // A bundle from elsewhere: its run is not here, so nothing is offered to compare.
    held.clear();
    const other = render(<ChainCard client={client} run="r-9" />);
    await settle();
    await settle();
    expect(other.text()).not.toContain("Compare last step");
    // A step that is not the last asks nothing of the bundle.
    request.mockClear();
    saveChain(localStorage, { digest: DIGEST, steps: 2, runs: ["r-8"], stopped: false, at: 2 });
    const first = render(<ChainCard client={client} run="r-8" />);
    await settle();
    expect(request).not.toHaveBeenCalled();
    first.unmount();
    other.unmount();
  });
});
