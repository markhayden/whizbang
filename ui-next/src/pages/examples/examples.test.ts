// @vitest-environment happy-dom
// Saved · an example (plan mU, task B9b; frame D3b.1): an example opens as a draft of its task
// that names what fell back, and runs nothing; an example whose task this build no longer has
// is not opened; an unrun draft of its task is replaced only on Replace draft; and the side
// list groups examples by kit and by the tools' families.
import { createElement, type VNode } from "preact";
import { act } from "preact/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Client } from "../../api/client";
import { draftOf, localStore, saveDraft } from "../../api/drafts";
import { draftOfExample, type Example, type OpenedExample } from "../../api/examples";
import type { Hello } from "../../api/types";
import { click, render } from "../../test/render";
import { ExamplesPage } from "./ExamplesPage";
import { FromExample } from "./FromExample";
import { fellBackWords, fromExampleOf, groupsOf, lineOf, openingOf, shownExamples } from "./examples";

const IMAGE = `sha256:${"ab".repeat(32)}`;

const HELLO: Hello = {
  version: "0.1.0",
  kits: [{ id: "rascal", name: "Rascal", tasks: [{ name: "remove_prompt", title: "Remove what you name", kind: "recipe" }] }],
  tools: [{ name: "change_map", kind: "primitive" }],
};

const example = (more: Partial<Example>): Example => ({ id: "e1", name: "Porch hose", notes: "", task: "remove_prompt", kit: "rascal", known: true, run: "r1", at_ms: 1, inputs: [{ port: "image", type: "image", id: IMAGE }], ...more });

const OPENED: OpenedExample = {
  task: "remove_prompt",
  kit: "rascal",
  title: "Remove what you name",
  values: { image: IMAGE, prompt: "the garden hose", fill: "bria" },
  example: { id: "e1", name: "Porch hose", notes: "", run: "r1" },
  fell_back: [{ argument: "fill", value: "bria", capability: "fill", kind: "no_key" }],
};

function client(examples: Example[]) {
  return {
    request: vi.fn((method: string, path: string) => {
      if (method === "GET" && path === "/api/examples") return Promise.resolve({ examples });
      if (method === "POST" && path.endsWith("/open")) return Promise.resolve(OPENED);
      return Promise.reject(new Error(`${method} ${path}`));
    }),
    blobUrl: vi.fn(() => Promise.resolve("blob:x")),
  } as unknown as Client & { request: ReturnType<typeof vi.fn> };
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => localStorage.clear());

describe("a saved example", () => {
  it("opens as a draft of its task that names the example and what fell back, and says nothing has run", () => {
    const draft = draftOfExample(OPENED, 5);
    expect(draft).toMatchObject({ kit: "rascal", task: "remove_prompt", values: { prompt: "the garden hose" }, at: 5 });
    expect(Object.keys(draft.pictures)).toEqual([IMAGE]);
    const from = fromExampleOf(draft);
    expect(from).toEqual({ id: "e1", name: "Porch hose", fellBack: OPENED.fell_back });
    expect(fellBackWords(OPENED.fell_back[0]!)).toBe("It asked for bria; its key is not set here, so this draft uses the config's default.");
    expect(fellBackWords({ argument: "x", value: "y", capability: "z", kind: "something new" })).toMatch(/it is not ready here/);
    const view = render(createElement(FromExample, { example: from! }) as VNode);
    expect(view.text()).toContain("From the example “Porch hose”. Nothing has run.");
    expect(view.text()).toContain("its key is not set here");
    view.unmount();
    expect(fromExampleOf({})).toBeUndefined();
  });

  it("is not opened when this build no longer has its task, and the page never asks the host to open it", async () => {
    expect(openingOf({ task: "gone_task", known: false }, localStore())).toBe("gone");
    const fake = client([example({ id: "e9", task: "gone_task", known: false, name: "Old one" })]);
    const go = vi.fn();
    const view = render(createElement(ExamplesPage, { client: fake, hello: HELLO, go }) as VNode);
    await settle();
    expect(view.text()).toContain("This build has no task gone_task; the example can't be opened.");
    expect(view.all("button").some((button) => button.textContent === "Open ›")).toBe(false);
    expect(fake.request.mock.calls.some(([method]) => method === "POST")).toBe(false);
    expect(go).not.toHaveBeenCalled();
    // Delete asks first, on the card; Keep it deletes nothing.
    click(view.all("button").find((button) => button.textContent === "Delete")!);
    expect(view.text()).toContain("Delete this example?");
    click(view.all("button").find((button) => button.textContent === "Keep it")!);
    expect(fake.request.mock.calls.some(([method]) => method === "DELETE")).toBe(false);
    view.unmount();
  });

  it("asks on its card before replacing an unrun draft of its task, and replaces it only on Replace draft", async () => {
    saveDraft(localStore(), { kit: "rascal", task: "remove_prompt", values: { prompt: "mine" }, pictures: {}, at: 1 });
    expect(openingOf({ task: "remove_prompt", known: true }, localStore())).toBe("ask");
    const fake = client([example({})]);
    const go = vi.fn();
    const view = render(createElement(ExamplesPage, { client: fake, hello: HELLO, go }) as VNode);
    await settle();
    click(view.get(".example__open"));
    // The question is on the card, and nothing was asked of the host yet.
    expect(view.get(".example--asking").textContent).toContain("You have an unrun remove_prompt draft. Replace it with this example?");
    expect(fake.request.mock.calls.some(([method]) => method === "POST")).toBe(false);
    click(view.all(".example__button").find((button) => button.textContent === "Open my draft")!);
    expect(go).toHaveBeenLastCalledWith("#/k/rascal/remove_prompt");
    expect(draftOf(localStore(), "remove_prompt")?.values.prompt).toBe("mine");
    // Replace draft pressed twice opens it once.
    const replace = view.all(".example__button").find((button) => button.textContent === "Replace draft")!;
    click(replace);
    click(replace);
    await settle();
    expect(fake.request.mock.calls.filter(([method]) => method === "POST")).toHaveLength(1);
    expect(draftOf(localStore(), "remove_prompt")?.values.prompt).toBe("the garden hose");
    expect(go).toHaveBeenLastCalledWith("#/k/rascal/remove_prompt");
    view.unmount();
  });

  it("groups examples by kit and by the tools' families, filters by name, and says each card's line", () => {
    const examples = [example({ id: "a", name: "Porch hose", at_ms: 1 }), example({ id: "b", name: "added", task: "change_map", kit: null, at_ms: 2, inputs: [{ port: "frame", type: "image", id: IMAGE }, { port: "against", type: "image", id: IMAGE }] })];
    const groups = groupsOf(examples, HELLO);
    expect(groups.slice(0, 2)).toEqual([
      { id: "all", label: "All", count: 2 },
      { id: "kit:rascal", label: "Rascal tasks", count: 1 },
    ]);
    expect(groups.find((one) => one.id === "tools:measuring")).toMatchObject({ label: "Measuring", count: 1, tools: true });
    expect(shownExamples(examples, HELLO, "all", "").map((one) => one.id)).toEqual(["b", "a"]);
    expect(shownExamples(examples, HELLO, "tools:measuring", "").map((one) => one.id)).toEqual(["b"]);
    expect(shownExamples(examples, HELLO, "all", "porch").map((one) => one.id)).toEqual(["a"]);
    expect(lineOf(examples[1]!)).toBe("change_map · 2 pictures");
  });
});
