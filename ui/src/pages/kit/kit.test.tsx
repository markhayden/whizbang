// @vitest-environment happy-dom
// A kit's page (plan mU, task B6; frame D3.2; D4.01's empty examples): the kit in its tone
// with what it holds counted, each recipe as a card whose Start opens its form, the kit's
// examples opened as drafts, and the states of a kit with nothing in it and of no such kit.
// It carries, in meaning, the counts and the empty kit of ui/src/components/navigation.test.tsx,
// "KitPanel and TaskRow" (Home's panels, home.test.tsx, carry the rest).
import { act } from "preact/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Client } from "../../api/client";
import { draftOf, localStore, saveDraft } from "../../api/drafts";
import type { Example } from "../../api/examples";
import type { Hello } from "../../api/types";
import { click, expectShownAsText, HOSTILE, render } from "../../test/render";
import { page } from "./route";
import { Kit } from "./Kit";

const IMAGE = `sha256:${"ab".repeat(32)}`;

const HELLO: Hello = {
  version: "0.1.0",
  kits: [
    {
      id: "rascal",
      name: "Rascal",
      line: "edit pictures",
      tools: 40,
      tasks: [
        { name: "remove_checked", title: "Remove and check", kind: "loop", uses: "squint", purpose: "Remove what you name, have Squint check it.", shape: "image + words → image", tools: ["remove_prompt", "check"] },
        { name: "rect", title: HOSTILE, kind: "recipe", purpose: "Make a box into a mask.", shape: "image + box → mask", tools: ["rect", "rasterize"] },
      ],
    },
    { id: "squint", name: "Squint", line: "check pictures", tools: 1, tasks: [{ name: "check", title: "Check an edit", kind: "loop" }] },
    { id: "pixel", name: "Pixel", line: "make pictures", tasks: [] },
  ],
};

const EXAMPLE: Example = { id: "e1", name: "protect · block", notes: "", task: "rect", title: "Mask a rectangle", kit: "rascal", known: true, run: "r1", at_ms: 1, picture: IMAGE };

function client(examples: Example[] = [EXAMPLE]) {
  return {
    request: vi.fn((method: string, path: string) => {
      if (path === "/api/examples") return Promise.resolve({ examples });
      if (method === "POST") return Promise.resolve({ task: "rect", kit: "rascal", title: "Mask a rectangle", values: { image: IMAGE }, example: { id: "e1", name: "protect · block", notes: "", run: "r1" }, fell_back: [] });
      return Promise.reject(new Error(path));
    }),
    blobUrl: vi.fn(() => Promise.resolve("blob:example")),
  } as unknown as Client;
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => localStorage.clear());

describe("a kit's page", () => {
  it("names the kit in its tone, counts its tasks, tools and examples, and lays out each recipe with its Start", async () => {
    const view = render(<Kit hello={HELLO} client={client()} kit="rascal" />);
    await settle();
    expect(view.get("h1").textContent).toBe("Rascal");
    expect(view.get(".kit-page__mark").className).toContain("tone--copper");
    expect(view.get(".kit-page__line").textContent).toBe("Edit pictures");
    expect(view.get(".kit-page__counts").textContent).toBe("2 tasks · 40 tools · 1 example");
    expect(view.get(".kit-page__runs").getAttribute("href")).toBe("#/history?kit=rascal");
    const cards = view.all(".recipe");
    expect(cards.map((card) => card.querySelector(".recipe__kind")?.textContent)).toEqual(["LOOP · USES SQUINT", "2 STEPS"]);
    expect(cards[0]!.querySelector(".recipe__kind")?.className).toContain("kit-tone--volt");
    expect(cards[1]!.querySelectorAll(".recipe__mark")).toHaveLength(2);
    expect(cards.map((card) => card.querySelector(".recipe__start")?.getAttribute("href"))).toEqual(["#/k/rascal/remove_checked", "#/k/rascal/rect"]);
    expect(cards[0]!.querySelector(".recipe__uses")?.textContent).toBe("uses remove_prompt · check");
    expect(cards[0]!.querySelector(".recipe__tool")?.getAttribute("href")).toBe("#/record/remove_prompt");
    expectShownAsText(view);
    expect(view.get(".example img").getAttribute("src")).toBe("blob:example");
    view.unmount();
  });

  it("opens an example as a draft, asking first when its task has a draft not yet run", async () => {
    const go = vi.fn();
    saveDraft(localStore(), { kit: "rascal", task: "rect", values: {}, pictures: {}, at: 1 });
    const view = render(<Kit hello={HELLO} client={client()} kit="rascal" go={go} />);
    await settle();
    click(view.get(".example__open"));
    expect(view.get(".example__question").textContent).toBe("You have an unrun Mask a rectangle draft. Replace it with this example?");
    expect(go).not.toHaveBeenCalled();
    click(view.get(".example__button--main"));
    await settle();
    expect(go).toHaveBeenLastCalledWith("#/k/rascal/rect");
    expect(draftOf(localStore(), "rect")?.values).toEqual({ image: IMAGE });
    view.unmount();
  });

  it("says a kit has no tasks and no examples yet, and a kit this build does not have", async () => {
    const view = render(<Kit hello={HELLO} client={client([])} kit="pixel" />);
    await settle();
    expect(view.get(".kit-page__counts").textContent).toBe("0 tasks · 0 tools · 0 examples");
    expect(view.text()).toContain("This kit has no tasks in this build.");
    expect(view.get(".empty").textContent).toContain("EXAMPLES · PIXEL TASKS");
    expect(view.get(".empty").textContent).toContain("No Pixel examples yet");
    view.rerender(<Kit hello={HELLO} client={client([])} kit="nothing" />);
    expect(view.text()).toContain("This build has no kit named nothing.");
    view.unmount();
  });

  it("takes a kit's address but not a task's, and puts the kit's chip in the top bar", () => {
    const route = { name: "kit", kit: "squint" } as const;
    expect(page.takes(route)).toBe(true);
    expect(page.takes({ name: "kit", kit: "squint", task: "check" })).toBe(false);
    expect(page.view({ route, client: client(), hello: HELLO }).where).toEqual({ kit: { name: "Squint", tone: "volt" } });
  });
});
