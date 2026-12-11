// @vitest-environment happy-dom
// History and Copy command (plan mU, task B7; frame D3.3): rows from the API with what was
// asked as text, the filter kept in the address (kit, result, words, a task's earlier runs),
// the figures of the same filter, and the command a row copies, with the config's note. And
// the replays filter and a chain made of picked runs (plan mU, task P1).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Client } from "../../api/client";
import type { Hello } from "../../api/types";
import { click, expectShownAsText, HOSTILE, input, render } from "../../test/render";
import { filterOf, withFilter } from "./calls";
import { History, WORDS_WAIT_MS, askedOf, pictureOf } from "./History";

const HELLO: Hello = {
  version: "0.1.0",
  kits: [
    { id: "rascal", name: "Rascal", tasks: [{ name: "remove_prompt", title: "Remove what you name", kind: "recipe" }] },
    { id: "squint", name: "Squint", tasks: [] },
  ],
} as unknown as Hello;

async function settle() {
  for (let at = 0; at < 6; at += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

function answering(answers: Record<string, unknown>): Client {
  return {
    request: vi.fn((_: string, path: string) => Promise.resolve(answers[path.split("?")[0]!])),
    blobUrl: vi.fn(() => new Promise(() => undefined)),
    bytes: vi.fn(() => Promise.reject(new Error("no bytes"))),
  } as unknown as Client;
}

const ROW = { run: "r-1", action: "remove_prompt", kit: "rascal", title: "Remove what you name", words: [HOSTILE], pictures: ["porch.png"], result: "done", models: ["fill"], time_ms: 1500, cost: 0.04, at_ms: 1_000 };
const STATS = { runs: 3, ended: { completed: 2, error: 1, invalid: 0, cancelled: 0, interrupted: 0 }, settled_micros: 40000 };

function asked(client: Client): string[] {
  return (client.request as ReturnType<typeof vi.fn>).mock.calls.map((call) => call[1] as string);
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("history", () => {
  it("lists each run by its task and what was asked, as text, with its outcome, time, cost and figures", async () => {
    const client = answering({ "/api/runs": { runs: [ROW, { ...ROW, run: "r-2", kit: null, title: null, action: "window", words: [], pictures: [], result: "pass", cost: 0 }], more: false }, "/api/stats": STATS });
    const view = render(<History hello={HELLO} client={client} query={new URLSearchParams("kit=rascal")} now={() => 61_000} />);
    await settle();
    const rows = view.all("[role=listitem][data-run]");
    expect(rows.map((row) => row.getAttribute("data-run"))).toEqual(["r-1", "r-2"]);
    expect(rows[0]!.querySelector(".run-row__task")!.textContent).toBe("Remove what you name");
    expect(rows[0]!.querySelector(".run-row__asked")!.textContent).toBe(`${HOSTILE} · porch.png`);
    expectShownAsText(view);
    expect(rows[0]!.textContent).toContain("DONE");
    expect(rows[0]!.querySelector(".run-row__time")!.textContent).toBe("1.5 s");
    expect(rows[0]!.querySelector(".run-row__cost")!.textContent).toBe("$0.04");
    expect(rows[0]!.querySelector(".run-row__open")!.getAttribute("href")).toBe("#/run/r-1");
    // A tool's run, under no kit, is named by its action, with a ring; a free one says so.
    expect(rows[1]!.querySelector(".run-row__task")!.textContent).toBe("window");
    expect(rows[1]!.querySelector(".run-row__tone--tool")).not.toBeNull();
    expect(rows[1]!.querySelector(".run-row__cost")!.textContent).toBe("free");
    expect(view.get(".history__foot").textContent).toContain("2 shown · 3 runs with their steps · 2 completed · 1 error");
    expect(view.get(".history__foot").textContent).toContain("these runs charged $0.04");
    expect(asked(client)).toContain("/api/runs?kit=rascal&limit=50");
    expect(asked(client)).toContain("/api/stats?kit=rascal");
    view.unmount();
  });

  it("keeps the filter in the address: kit, result and words, each made from the address as it is", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const client = answering({ "/api/runs": { runs: [ROW], more: false }, "/api/stats": STATS });
    const go = vi.fn();
    const view = render(<History hello={HELLO} client={client} query={new URLSearchParams("result=fail")} go={go} />);
    await vi.runAllTimersAsync();
    click(view.all<HTMLButtonElement>(".history__kit").find((one) => one.textContent === "Squint")!);
    expect(go).toHaveBeenLastCalledWith("#/history?result=fail&kit=squint");
    const select = view.get<HTMLSelectElement>(".history__result");
    expect(select.value).toBe("fail");
    select.value = "pass";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(go).toHaveBeenLastCalledWith("#/history?result=pass");
    input(view.get<HTMLInputElement>("#history-words"), "  garden ");
    expect(go).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(WORDS_WAIT_MS);
    expect(go).toHaveBeenLastCalledWith("#/history?result=fail&words=garden");
    view.unmount();
  });

  it("sets the words box from the address whenever it changes elsewhere, and keeps what is typed past its own change", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const client = answering({ "/api/runs": { runs: [ROW], more: false }, "/api/stats": STATS });
    const go = vi.fn();
    const view = render(<History hello={HELLO} client={client} query={new URLSearchParams("words=cat")} go={go} />);
    await vi.runAllTimersAsync();
    const box = () => view.get<HTMLInputElement>("#history-words");
    expect(box().value).toBe("cat");
    // The top bar's History: the address loses its words, and so does the box.
    view.rerender(<History hello={HELLO} client={client} query={new URLSearchParams()} go={go} />);
    await vi.runAllTimersAsync();
    expect(box().value).toBe("");
    // Back to an address of other words.
    view.rerender(<History hello={HELLO} client={client} query={new URLSearchParams("words=dog")} go={go} />);
    await vi.runAllTimersAsync();
    expect(box().value).toBe("dog");
    expect(go).not.toHaveBeenCalled();
    // The page's own change comes back while more is typed: the box keeps what was typed.
    input(box(), "dogs");
    await vi.advanceTimersByTimeAsync(WORDS_WAIT_MS);
    expect(go).toHaveBeenLastCalledWith("#/history?words=dogs");
    input(box(), "dogs and");
    view.rerender(<History hello={HELLO} client={client} query={new URLSearchParams("words=dogs")} go={go} />);
    await vi.advanceTimersByTimeAsync(0);
    expect(box().value).toBe("dogs and");
    // A kit picked while typing changes the address but not its words: the box is left alone.
    view.rerender(<History hello={HELLO} client={client} query={new URLSearchParams("words=dogs&kit=squint")} go={go} />);
    await vi.advanceTimersByTimeAsync(0);
    expect(box().value).toBe("dogs and");
    view.unmount();
  });

  it("shows no rows of the filter before under a refusal", async () => {
    let refuse = false;
    const client = answering({ "/api/stats": STATS });
    client.request = vi.fn((_: string, path: string) => (path.startsWith("/api/runs") ? (refuse ? Promise.reject(new Error("refused")) : Promise.resolve({ runs: [ROW], more: false })) : Promise.resolve(STATS))) as Client["request"];
    const view = render(<History hello={HELLO} client={client} query={new URLSearchParams()} />);
    await settle();
    expect(view.all("[data-run]")).toHaveLength(1);
    refuse = true;
    view.rerender(<History hello={HELLO} client={client} query={new URLSearchParams("kit=squint")} />);
    await settle();
    expect(view.get(".history__problem").textContent).toBe("Error: refused");
    expect(view.all("[data-run]")).toHaveLength(0);
    view.unmount();
  });

  it("lists a task's earlier runs, named, and lets the task go", async () => {
    // The old workspace's list of a task's earlier runs (ui/src/screens/workspace.test.tsx):
    // the new design finds them here, from the report's "Earlier runs of this task".
    const client = answering({ "/api/runs": { runs: [ROW, { ...ROW, run: "r-0" }], more: false }, "/api/stats": STATS });
    const go = vi.fn();
    const view = render(<History hello={HELLO} client={client} query={new URLSearchParams("task=remove_prompt")} go={go} />);
    await settle();
    expect(asked(client)).toContain("/api/runs?task=remove_prompt&limit=50");
    expect(asked(client)).toContain("/api/stats?task=remove_prompt");
    expect(view.get(".history__task").textContent).toContain("Earlier runs of Remove what you name");
    expect(view.all("[data-run]").map((row) => row.getAttribute("data-run"))).toEqual(["r-1", "r-0"]);
    click(view.get(".history__task-clear"));
    expect(go).toHaveBeenLastCalledWith("#/history");
    view.unmount();
  });

  it("asks for the next page after the last run, and says when nothing matches", async () => {
    const pages = [{ runs: [ROW], more: true }, { runs: [{ ...ROW, run: "r-0" }], more: false }];
    const client = { ...answering({ "/api/stats": STATS }) } as Client;
    client.request = vi.fn((_: string, path: string) => Promise.resolve(path.startsWith("/api/runs") ? pages.shift() : STATS)) as Client["request"];
    const view = render(<History hello={HELLO} client={client} query={new URLSearchParams()} />);
    await settle();
    click(view.all<HTMLButtonElement>("button").find((one) => one.textContent === "More runs")!);
    await settle();
    expect(asked(client)).toContain("/api/runs?limit=50&before=r-1");
    expect(view.all("[data-run]")).toHaveLength(2);
    expect(view.root.textContent).not.toContain("More runs");
    view.unmount();
    const none = render(<History hello={HELLO} client={answering({ "/api/runs": { runs: [], more: false }, "/api/stats": STATS })} query={new URLSearchParams("words=nothing")} />);
    await settle();
    expect(none.text()).toContain("No run matches this filter.");
    none.unmount();
  });

  it("copies a row's command and shows it, with the note when the config has changed", async () => {
    const client = answering({ "/api/runs": { runs: [ROW], more: false }, "/api/stats": STATS, "/api/runs/r-1/command": { command: `whizbang run remove_prompt --prompt '${HOSTILE}'`, config_changed: true } });
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const view = render(<History hello={HELLO} client={client} query={new URLSearchParams()} />);
    await settle();
    click(view.all<HTMLButtonElement>(".run-row__button").find((one) => one.textContent === "Copy command")!);
    await settle();
    expect(asked(client)).toContain("/api/runs/r-1/command");
    expect(writeText).toHaveBeenCalledWith(`whizbang run remove_prompt --prompt '${HOSTILE}'`);
    expect(view.get(".command__text").textContent).toBe(`whizbang run remove_prompt --prompt '${HOSTILE}'`);
    expect(view.get(".command__said").textContent).toContain("Copied.");
    expect(view.get(".command__note").textContent).toBe("The config has changed since this run: the command runs under the config as it is now.");
    expect(view.root.querySelector("img[onerror]")).toBeNull();
    click(view.get(".command__close"));
    expect(view.root.querySelector(".command")).toBeNull();
    view.unmount();
  });

  it("shows the command to copy by hand when the clipboard throws", async () => {
    const client = answering({ "/api/runs": { runs: [ROW], more: false }, "/api/stats": STATS, "/api/runs/r-1/command": { command: "whizbang run x", config_changed: false } });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => { throw new Error("not allowed"); } }, configurable: true });
    const view = render(<History hello={HELLO} client={client} query={new URLSearchParams()} />);
    await settle();
    click(view.all<HTMLButtonElement>(".run-row__button").find((one) => one.textContent === "Copy command")!);
    await settle();
    expect(view.get(".command__text").textContent).toBe("whizbang run x");
    expect(view.get(".command__said").textContent).toBe("Select the command and copy it: the page could not reach the clipboard.");
    view.unmount();
  });

  it("keeps the replays asked for in the address, and leaves them out by default", async () => {
    const client = answering({ "/api/runs": { runs: [ROW], more: false }, "/api/stats": STATS });
    const go = vi.fn();
    const view = render(<History hello={HELLO} client={client} query={new URLSearchParams("kit=rascal&replayed=only")} go={go} />);
    await settle();
    expect(asked(client)).toContain("/api/runs?kit=rascal&replayed=only&limit=50");
    expect(asked(client)).toContain("/api/stats?kit=rascal&replayed=only");
    const select = view.get<HTMLSelectElement>(".history__result--replays");
    expect(select.value).toBe("only");
    expect(Array.from(select.options).map((one) => [one.value, one.textContent])).toEqual([["", "Without replays"], ["include", "With replays"], ["only", "Replays only"]]);
    // The host's default, named in the address, is the first option.
    view.rerender(<History hello={HELLO} client={client} query={new URLSearchParams("kit=rascal&replayed=exclude")} go={go} />);
    await settle();
    expect(view.get<HTMLSelectElement>(".history__result--replays").value).toBe("");
    select.value = "include";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(go).toHaveBeenLastCalledWith("#/history?kit=rascal&replayed=include");
    select.value = "";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(go).toHaveBeenLastCalledWith("#/history?kit=rascal");
    view.unmount();
  });

  it("makes a chain of runs picked in order, checked by the host, and bundles it as one file", async () => {
    const SUMMARY = {
      digest: `sha256:${"d".repeat(64)}`,
      steps: [
        { step: 0, run: "r-1", action: "remove_prompt", version: "1", runs: 1, replayable: true, why: null, inputs: [] },
        { step: 1, run: "r-2", action: "source-fidelity", version: "1", runs: 1, replayable: true, why: null, inputs: [{ port: "candidate", place: 0, artifact: null, from: { step: 0, port: "image", place: 0 } }] },
      ],
      holds: { records: 2, files: 2 },
      withheld: [],
    };
    const client = answering({ "/api/runs": { runs: [{ ...ROW, run: "r-2" }, ROW], more: false }, "/api/stats": STATS, "/api/bundles/chain": SUMMARY });
    const postBytes = vi.fn(() => Promise.resolve(new Blob([new Uint8Array(2048)])));
    (client as unknown as { postBytes: unknown }).postBytes = postBytes;
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:chain");
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    const view = render(<History hello={HELLO} client={client} query={new URLSearchParams()} />);
    await settle();
    expect(view.all(".history__pick")).toHaveLength(0);
    const make = () => view.all<HTMLButtonElement>("button").find((one) => one.textContent === "Make a chain" || one.textContent === "Cancel the chain")!;
    click(make());
    const bundle = () => view.all<HTMLButtonElement>(".history__chain button").find((one) => one.textContent === "Bundle chain")!;
    expect(bundle().disabled).toBe(true);
    expect(view.get(".history__chain-title").textContent).toBe("Making a chain · 0 picked");
    const pick = (run: string) => view.get<HTMLButtonElement>(`[data-run="${run}"] .history__pick`);
    // Picked in the order they ran: the older first.
    click(pick("r-1"));
    click(pick("r-2"));
    expect(pick("r-1").textContent).toBe("Picked 1");
    expect(pick("r-2").getAttribute("aria-pressed")).toBe("true");
    await settle();
    expect(client.request).toHaveBeenLastCalledWith("POST", "/api/bundles/chain", { runs: ["r-1", "r-2"], check: true });
    expect(view.get(".history__chain-title").textContent).toBe("Making a chain · 2 picked · 1 link");
    expect(view.get(".history__chain-link").textContent).toBe("↳ link: 1's image → 2's candidate");
    expect(bundle().disabled).toBe(false);
    click(bundle());
    await settle();
    expect(postBytes).toHaveBeenCalledWith("/api/bundles/chain", { runs: ["r-1", "r-2"] });
    expect(names).toEqual(["chain-r-1.whizbang-bundle"]);
    expect(view.all(".history__chain")).toHaveLength(0);
    expect(view.get(".history__saved").textContent).toBe("Saved chain-r-1.whizbang-bundle: a chain of 2 steps, 2.0 KB. Take it into another playground on its Bundles page.");
    view.unmount();
  });

  it("writes one chain at a time, and drops an answer of picks no longer shown", async () => {
    const SUMMARY = { digest: `sha256:${"d".repeat(64)}`, steps: [], holds: { records: 1, files: 1 }, withheld: [] };
    const client = answering({ "/api/runs": { runs: [{ ...ROW, run: "r-2" }, ROW], more: false }, "/api/stats": STATS, "/api/bundles/chain": SUMMARY });
    const answers: Array<{ ok: (blob: Blob) => void; no: (error: Error) => void }> = [];
    const postBytes = vi.fn(() => new Promise<Blob>((ok, no) => void answers.push({ ok, no })));
    (client as unknown as { postBytes: unknown }).postBytes = postBytes;
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:chain");
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    const view = render(<History hello={HELLO} client={client} query={new URLSearchParams()} />);
    await settle();
    const button = (words: string) => view.all<HTMLButtonElement>("button").find((one) => one.textContent === words)!;
    const bundle = () => button("Bundle chain");
    click(button("Make a chain"));
    click(view.get(`[data-run="r-1"] .history__pick`));
    await settle();
    // A double press: one bundle asked for, the button off while it is written.
    click(bundle());
    click(bundle());
    expect(postBytes).toHaveBeenCalledTimes(1);
    expect(bundle().disabled).toBe(true);
    // A late refusal of those picks does not land on the new ones.
    click(view.get(`[data-run="r-2"] .history__pick`));
    await settle();
    answers[0]!.no(new Error("a refusal of the picks before"));
    await settle();
    expect(view.all(".history__chain [role=alert]")).toHaveLength(0);
    expect(view.get(".history__chain-title").textContent).toBe("Making a chain · 2 picked");
    expect(bundle().disabled).toBe(false);
    // A late success of a chain cancelled and started again closes nothing and saves nothing.
    click(bundle());
    expect(postBytes).toHaveBeenCalledTimes(2);
    click(button("Cancel the chain"));
    click(button("Make a chain"));
    answers[1]!.ok(new Blob([new Uint8Array(10)]));
    await settle();
    expect(names).toEqual([]);
    expect(view.all(".history__chain")).toHaveLength(1);
    expect(view.all(".history__saved")).toHaveLength(0);
    view.unmount();
  });

  it("says the host's refusal of a chain and offers no bundle", async () => {
    const client = answering({ "/api/runs": { runs: [ROW], more: false }, "/api/stats": STATS });
    client.request = vi.fn((method: string, path: string) => (method === "POST" ? Promise.reject(new Error(`run r-1 was called by another run: ${HOSTILE}`)) : Promise.resolve(path.startsWith("/api/runs") ? { runs: [ROW], more: false } : STATS))) as Client["request"];
    const view = render(<History hello={HELLO} client={client} query={new URLSearchParams()} />);
    await settle();
    click(view.all<HTMLButtonElement>("button").find((one) => one.textContent === "Make a chain")!);
    click(view.get(`[data-run="r-1"] .history__pick`));
    await settle();
    expect(view.get(".history__chain").className).toContain("history__chain--refused");
    expect(view.get(".history__chain [role=alert]").textContent).toContain("was called by another run");
    expectShownAsText(view);
    expect(view.all<HTMLButtonElement>(".history__chain button").find((one) => one.textContent === "Bundle chain")!.disabled).toBe(true);
    // Cancel the chain: the picks go with it.
    click(view.all<HTMLButtonElement>("button").find((one) => one.textContent === "Cancel the chain")!);
    expect(view.all(".history__chain, .history__pick")).toHaveLength(0);
    view.unmount();
  });

  it("opens a row's report from ⋯", async () => {
    const view = render(<History hello={HELLO} client={answering({ "/api/runs": { runs: [ROW], more: false }, "/api/stats": STATS })} query={new URLSearchParams()} />);
    await settle();
    click(view.get(".run-row__button--square"));
    expect(view.get(".history__menu [role=menuitem]").getAttribute("href")).toBe("#/run/r-1/report");
    view.unmount();
  });
});

describe("history's pure parts", () => {
  it("keeps only the filter's fields, and sets or drops one", () => {
    expect(filterOf(new URLSearchParams("kit=rascal&evil=1&words=")).toString()).toBe("kit=rascal");
    expect(withFilter(new URLSearchParams("kit=rascal"), "kit", "").toString()).toBe("");
    expect(withFilter(new URLSearchParams("kit=rascal"), "task", "window").toString()).toBe("kit=rascal&task=window");
  });

  it("says what was asked and which picture a row shows", () => {
    expect(askedOf({ words: ["the hose"], pictures: ["porch.png"] })).toBe("the hose · porch.png");
    expect(pictureOf({ thumb: "sha256:a", outputs: [{ port: "mask", type: "mask", id: "sha256:m" }, { port: "image", type: "image", id: "sha256:b" }] })).toBe("sha256:b");
    expect(pictureOf({ thumb: "sha256:a", outputs: [] })).toBe("sha256:a");
  });
});
