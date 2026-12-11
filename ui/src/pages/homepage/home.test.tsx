// @vitest-environment happy-dom
// Home (plan mU, task B6; frame D3.1): a picture picked on Home or in search starts a task
// with it, carried from ui/src/screens/home.test.tsx, "a picture picked on Home"; each kit's
// panel and the tools, carried from ui/src/components/navigation.test.tsx, "KitPanel and
// TaskRow"; and Continue, carried from its "ContinueRow".
import { act } from "preact/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type Client } from "../../api/client";
import { DRAFTS_KEY, draftOf, localStore, saveDraft } from "../../api/drafts";
import type { Hello, OpenRun, Picture } from "../../api/types";
import { click, expectShownAsText, HOSTILE, render } from "../../test/render";
import { Home } from "./Home";
import { draftWith, startersOf } from "./picked";

const PORCH: Picture = { id: `sha256:${"ab".repeat(32)}`, name: "porch.png", width: 64, height: 48 };

const HELLO: Hello = {
  version: "0.1.0",
  kits: [
    {
      id: "rascal",
      name: "Rascal",
      line: "edit pictures",
      tools: 12,
      tasks: [
        { name: "remove_prompt", title: "Remove what you name", shape: "image + words → image", fields: [{ name: "image", kind: "picture", artifact: "image", required: true }, { name: "prompt", kind: "text" }] },
        { name: "remove_checked", title: "Remove and check", shape: "image + words → image", kind: "loop", uses: "squint", fields: [{ name: "prompt", kind: "text" }] },
        { name: "words_only", title: HOSTILE, shape: "words → image", fields: [{ name: "prompt", kind: "text" }] },
        { name: "rect", title: "Mask a rectangle", shape: "image + box → mask", fields: [] },
        { name: "seam", title: "Heal a panorama seam", shape: "image → image", fields: [] },
      ],
    },
    { id: "squint", name: "Squint", line: "check pictures", tasks: [{ name: "brief-compliance", title: "Check against a brief", fields: [{ name: "candidate", kind: "picture", required: true }, { name: "references", kind: "pictures", artifact: "image" }] }] },
    { id: "pixel", name: "Pixel", line: "make pictures", tasks: [] },
  ],
  tools: [{ name: "fill", title: "fill", kind: "primitive", purpose: "Paints over the masked area" }],
};

/** A client whose library lists `listed`, whose card is of `kept` or of nothing, and whose open runs are `open`. */
function client(listed: Picture[] = [PORCH], kept: Picture | null = PORCH, open: OpenRun[] = []): Client {
  const row = (one: Picture) => ({ id: one.id, name: one.name, runs: 0, imported: true });
  return {
    openRuns: vi.fn(() => Promise.resolve(open)),
    request: vi.fn((_method: string, path: string) => {
      if (path.startsWith("/api/library?")) return Promise.resolve({ pictures: listed.map(row), more: false, counts: { all: listed.length, named: listed.length, inputs: 0, imported: listed.length } });
      if (path.startsWith("/api/library/"))
        return kept ? Promise.resolve({ ...row(kept), width: kept.width, height: kept.height, bytes: 2048, first_ms: new Date(2026, 10, 24, 14, 2).getTime(), runs_list: [] }) : Promise.reject(new ApiError(404, "the store holds no picture of that identity"));
      return Promise.reject(new ApiError(404, "no such route"));
    }),
    blobUrl: vi.fn(() => Promise.resolve("blob:porch")),
    uploadPicture: vi.fn(() => Promise.resolve(PORCH)),
  } as unknown as Client;
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => localStorage.clear());

describe("a picture picked on Home", () => {
  it("lists every task that takes a picture, with the field it goes in", () => {
    const starters = startersOf(HELLO);
    expect(starters.map((one) => [one.task.name, one.field.name])).toEqual([
      ["remove_prompt", "image"],
      ["brief-compliance", "candidate"],
    ]);
    expect(draftWith(starters[0]!, PORCH, 5)).toEqual({ kit: "rascal", task: "remove_prompt", values: { image: PORCH.id }, pictures: { [PORCH.id]: PORCH }, at: 5 });
    expect(draftWith(starters[1]!, PORCH, 5).values).toEqual({ candidate: PORCH.id });
  });

  it("opens from a tile, and a task picked opens its draft with the picture given", async () => {
    const go = vi.fn();
    const made = client();
    const view = render(<Home hello={HELLO} client={made} go={go} />);
    await settle();
    click(view.get(".home__pictures .home__pick"));
    expect(go).toHaveBeenLastCalledWith(`#/?picture=${PORCH.id}`);
    view.rerender(<Home hello={HELLO} client={made} go={go} picture={PORCH.id} />);
    await settle();
    const panel = view.get("[role=region]");
    expect(panel.getAttribute("aria-label")).toBe("Start a task with porch.png");
    expect(view.all(".picked__task").map((one) => one.textContent)).toEqual(["Remove what you nameRascal · as its image", "Check against a briefSquint · as its candidate"]);
    expect(view.get(".home__pictures .home__pick--picked").getAttribute("aria-pressed")).toBe("true");
    click(view.all(".picked__task")[1]!);
    expect(go).toHaveBeenLastCalledWith("#/k/squint/brief-compliance");
    expect(draftOf(localStore(), "brief-compliance")?.values).toEqual({ candidate: PORCH.id });
    view.unmount();
  });

  it("replaces a draft not yet run only once the person says so", async () => {
    saveDraft(localStore(), { kit: "rascal", task: "remove_prompt", values: { prompt: "the hose" }, pictures: {}, at: 1 });
    const go = vi.fn();
    const view = render(<Home hello={HELLO} client={client()} go={go} picture={PORCH.id} />);
    await settle();
    click(view.all(".picked__task")[0]!);
    expect(go).not.toHaveBeenCalled();
    expect(view.get(".picked__replacing").textContent).toContain("This replaces the draft of Remove what you name");
    expect(draftOf(localStore(), "remove_prompt")?.values).toEqual({ prompt: "the hose" });
    click(view.get(".picked__replacing .picked__button--main"));
    expect(go).toHaveBeenLastCalledWith("#/k/rascal/remove_prompt");
    expect(draftOf(localStore(), "remove_prompt")?.values).toEqual({ image: PORCH.id });
    expect(localStorage.getItem(DRAFTS_KEY)).toContain(PORCH.id);
    view.unmount();
  });

  it("brings the panel into view once for a picture, not on every render", async () => {
    const scrolled = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrolled;
    try {
      const made = client();
      const view = render(<Home hello={HELLO} client={made} picture={PORCH.id} />);
      await settle();
      view.rerender(<Home hello={HELLO} client={made} picture={PORCH.id} />);
      await settle();
      view.rerender(<Home hello={HELLO} client={made} picture={PORCH.id} />);
      await settle();
      expect(scrolled).toHaveBeenCalledTimes(1);
      view.unmount();
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it("looks up a picture past the library's first page by its identity, and says what the store knows of it", async () => {
    const made = client([], PORCH);
    const view = render(<Home hello={HELLO} client={made} picture={PORCH.id} />);
    await settle();
    expect(made.request).toHaveBeenCalledWith("GET", `/api/library/${PORCH.id}`);
    const region = view.get("[role=region]");
    expect(region.getAttribute("aria-label")).toBe("Start a task with porch.png");
    expect(region.textContent).toContain("64 × 48 · 2.0 KB");
    expect(region.textContent).toContain("First used 24 Nov 14:02");
    expect(region.textContent).toContain("Imported, not run yet");
    view.unmount();
  });

  it("says a picture the store does not hold is missing, and offers no task", async () => {
    const view = render(<Home hello={HELLO} client={client([], null)} picture={PORCH.id} />);
    await settle();
    expect(view.get("[role=region] [role=alert]").textContent).toContain("holds no picture");
    expect(view.all(".picked__task")).toHaveLength(0);
    view.unmount();
  });

  it("keeps each chip's answer to its chip, and says a list that failed rather than none", async () => {
    const answers: Record<string, (value: unknown) => void> = {};
    const failures: Record<string, (error: unknown) => void> = {};
    const made = {
      openRuns: vi.fn(() => Promise.resolve([])),
      request: vi.fn(
        (_method: string, path: string) =>
          new Promise((resolve, reject) => {
            answers[path] = resolve;
            failures[path] = reject;
          }),
      ),
      blobUrl: vi.fn(() => new Promise(() => undefined)),
    } as unknown as Client;
    const view = render(<Home hello={HELLO} client={made} />);
    await settle();
    const all = "/api/library?show=all&limit=24";
    expect(answers[all]).toBeTruthy();
    click(view.all<HTMLElement>(".home__chip").find((one) => one.textContent?.startsWith("Named"))!);
    await settle();
    const named = "/api/library?show=named&limit=24";
    // The answer for All comes after Named was chosen: it is dropped.
    const row = (id: string) => ({ id, name: id, runs: 0, imported: true });
    const counts = { all: 1, named: 1, inputs: 0, imported: 1 };
    answers[all]!({ pictures: [row(PORCH.id)], more: true, counts });
    await settle();
    expect(view.all(".home__tile")).toHaveLength(0);
    expect(view.text()).not.toContain("No pictures yet");
    failures[named]!(new ApiError(500, "the store could not answer"));
    await settle();
    expect(view.get(".home__library [role=alert]").textContent).toContain("the store could not answer");
    expect(view.text()).not.toContain("No pictures yet");
    view.unmount();
  });
});

describe("the kits and the tools on Home", () => {
  it("lays out each kit's panel in its tone with its first tasks, each a link, and names the rest", async () => {
    const view = render(<Home hello={HELLO} client={client()} />);
    await settle();
    expect(view.get("h1").textContent).toBe("whizbang · Home");
    const rascal = view.get("[aria-label=Rascal]");
    expect(rascal.querySelector("h2")?.textContent).toBe("Rascal");
    expect(rascal.querySelector(".list-panel__mark")?.className).toContain("tone--copper");
    expect(rascal.querySelector(".list-panel__count")?.textContent).toBe("5 tasks");
    const rows = Array.from(rascal.querySelectorAll<HTMLAnchorElement>(".list-panel__row"));
    expect(rows).toHaveLength(4);
    expect(rows[0]!.getAttribute("href")).toBe("#/k/rascal/remove_prompt");
    expect(rows[1]!.textContent).toContain("Remove and check · uses Squint");
    expectShownAsText(view);
    const more = rascal.querySelector(".list-panel__more")!;
    expect(more.textContent).toBe("+1 task: heal a panorama seam ›");
    expect(more.getAttribute("href")).toBe("#/k/rascal");
    // A kit with no tasks still opens its page; a kit of few names no rest.
    const pixel = view.get("[aria-label=Pixel]");
    expect(pixel.querySelector(".list-panel__mark")?.className).toContain("tone--unsure");
    expect(pixel.querySelector(".list-panel__count")?.textContent).toBe("0 tasks");
    expect(pixel.querySelector(".list-panel__more")?.textContent).toBe("All of Pixel ›");
    const tools = view.get("[aria-label=Tools]");
    expect(tools.querySelector(".list-panel__count")?.textContent).toBe("1 tool");
    expect(tools.querySelector(".list-panel__row")?.getAttribute("href")).toBe("#/record/fill");
    view.unmount();
  });

  it("says when this build lists no kits", async () => {
    const view = render(<Home hello={{ version: "0.1.0" }} client={client([])} />);
    await settle();
    expect(view.text()).toContain("This build lists no kits yet.");
    expect(view.text()).toContain("No pictures yet.");
    view.unmount();
  });
});

describe("Continue", () => {
  it("lists a run going and a draft, each opening where it is, or says there is none", async () => {
    const go = vi.fn();
    const empty = render(<Home hello={HELLO} client={client()} go={go} />);
    await settle();
    expect(empty.get(".home__continue").textContent).toContain("Nothing is running and there are no drafts.");
    empty.unmount();
    saveDraft(localStore(), { kit: "rascal", task: "remove_prompt", values: { image: PORCH.id }, pictures: { [PORCH.id]: { id: PORCH.id, name: HOSTILE } }, at: Date.now() - 12 * 60_000 });
    const run: OpenRun = { run: "run-1", action: "brief-compliance", started_ms: Date.now(), state: "running" };
    const view = render(<Home hello={HELLO} client={client([PORCH], PORCH, [run])} go={go} />);
    await settle();
    const rows = view.all(".continue-row");
    expect(rows.map((one) => one.textContent)).toEqual(["Check against a briefSquint · run-1RUNNINGnow", `Remove what you namerascal · ${HOSTILE}DRAFT12m ago`]);
    expectShownAsText(view);
    expect(rows[1]!.querySelector("img")?.getAttribute("src")).toBe("blob:porch");
    click(rows[0]!);
    expect(go).toHaveBeenLastCalledWith("#/run/run-1");
    click(rows[1]!);
    expect(go).toHaveBeenLastCalledWith("#/k/rascal/remove_prompt");
    view.unmount();
  });
});
