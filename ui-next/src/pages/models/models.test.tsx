// @vitest-environment happy-dom
// Models (plan mU, task B8; frames D3.5 and D6.3): the catalogue's models with their one action
// each and an install's progress in bytes of bytes, the backends with whether a key is set
// (never a key) and whether their recipient is approved, and the allowance with its reset.
// It carries, in meaning, every assertion of ui/src/screens/models/Models.test.tsx, "the
// models screen", and of ui/src/components/pictures.test.tsx, "ModelRow"; "the allowance row"
// is D3.5's half of ui/src/components/status.test.tsx's
// "ProgressBar, SpendMeter, AllowanceBar, CostTable", which task B3 retires with its half.
import { act } from "preact/test-utils";
import { describe, expect, it, vi } from "vitest";
import type { Client } from "../../api/client";
import { click, expectShownAsText, HOSTILE, input, render } from "../../test/render";
import { AllowanceRow } from "./Allowance";
import { isAllowance, lineOf, stateOf, type Spend } from "./catalogue";
import { ModelRow } from "./ModelRow";
import { Models } from "./Models";
import { page } from "./route";

const MODELS = {
  models: [
    { name: "pocket", title: "Pocket", bytes: 5596, files: 3, state: "not_installed", why: "not installed", files_done: null, bytes_done: null, sign_in: "none" },
    { name: "sam3", title: "SAM 3", bytes: 3_400_000_000, files: 9, state: "not_installed", why: "not installed", files_done: null, sign_in: "not_named" },
    { name: "tiny", title: HOSTILE, bytes: 200_000_000, files: 4, state: "installed", why: "installed", files_done: null, sign_in: "none" },
    { name: "depth", title: "Depth", bytes: 1_400_000_000, files: 3, state: "not_installed", why: "not installed", files_done: 1, bytes_done: 600_000_000, sign_in: "none", install: "installing" },
  ],
  installing: "depth",
};
const BACKENDS = {
  backends: [
    { capability: "segment", name: "local-seg", local: true, model: "tiny", access: "local" },
    { capability: "fill", name: "cloud-fill", local: false, access: "key_set", price: { kind: "at_most", usd: 0.04 } },
    { capability: "fill", name: "remote-fill", local: false, access: "no_key_needed", price: { kind: "at_most", usd: 0.04 } },
    { capability: "judge", name: "keyless-judge", local: false, access: "no_key", price: { kind: "about", usd: 0.002 } },
    { capability: "judge", name: "cloud-judge", local: false, access: "no_key_needed", price: { kind: "free" } },
  ],
};
const EGRESS = {
  recipients: [
    { key: "0@r1", origin: "https://fill.example.org", account: null, upstreams: [], approved: ["source_images", "derived_images"], table: { name: "fill", upstreams: [], classes: ["source_images", "derived_images"] }, senders: [{ capability: "fill", backend: "cloud-fill", sends: ["source_images", "derived_images"] }] },
    { key: "1@r1", origin: "https://remote-fill.example.org", account: null, upstreams: [], approved: [], table: null, senders: [{ capability: "fill", backend: "remote-fill", sends: ["source_images", "derived_images"] }] },
    { key: "2@r1", origin: "https://judge.example.org", account: null, upstreams: [], approved: ["source_images", "prompts", "evidence"], table: { name: "judge", upstreams: [], classes: ["source_images", "prompts", "evidence"] }, senders: [{ capability: "judge", backend: "cloud-judge", sends: ["source_images", "prompts", "evidence"] }] },
  ],
  runs_going: [],
};
const SPEND: Spend = {
  epoch: 2,
  allowance: 10,
  since_ms: Date.UTC(2026, 10, 2),
  counted: { exactly: true, sum: { usd: 2.48 } },
  charged: { usd: 2.4 },
  held: { usd: 0.08 },
  left: 7.52,
  call_cap: 1.5,
  config: "whizbang.toml",
};

function hosted(models: unknown = MODELS, egress: () => Promise<unknown> = () => Promise.resolve(EGRESS)) {
  const request = vi.fn((method: string, path: string, _body?: unknown) => {
    if (path === "/api/backends") return Promise.resolve(BACKENDS);
    if (path === "/api/spend") return Promise.resolve(SPEND);
    if (path === "/api/egress") return egress();
    if (path === "/api/spend/reset") return Promise.resolve({ allowance: 20, epoch: 3 });
    if (path === "/api/models/tiny" && method === "DELETE") return Promise.reject(new Error("tiny is in use by a run going, so it was not removed"));
    if (method === "POST" || method === "DELETE") return Promise.resolve({});
    return Promise.reject(new Error(`unexpected ${method} ${path}`));
  });
  const poll = vi.fn((_: (after: number) => string, next: (answer: unknown) => unknown, _onError?: unknown, _options?: unknown) => {
    void Promise.resolve().then(() => next(models));
    return () => undefined;
  });
  const settled = vi.fn();
  return { client: { request, poll, settled } as unknown as Client, request, poll, settled };
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const panels = (view: ReturnType<typeof render>) => view.all(".models-panel").map((panel) => Array.from(panel.querySelectorAll(".model-row:not(.model-row--another)")).map((row) => (row.textContent ?? "").replace(/\s+/g, " ")));
const button = (view: ReturnType<typeof render>, words: string) => view.all<HTMLButtonElement>("button").find((one) => one.textContent === words)!;

describe("the models page", () => {
  it("shows each model with its one action, each backend with whether its key is set and its recipient approved, and never a key", async () => {
    const { client } = hosted();
    const view = render(<Models client={client} />);
    await settle();
    const [mac, cloud] = panels(view);
    expect(mac).toHaveLength(4);
    expect(mac![0]).toContain("Get");
    expect(mac![1]).toContain("NOT SET UP");
    expect(mac![1]).toContain("needs a sign-in the config does not name");
    expect(mac![1]).toContain("How to add");
    expect(mac![1]).not.toContain("Get");
    expect(mac![2]).toContain("READY");
    expect(mac![2]).toContain("used by segment · local-seg");
    expect(mac![2]).toContain("Remove");
    // An install counts bytes of bytes (task B0f), with Cancel.
    expect(mac![3]).toContain("600 MB of 1.4 GB");
    expect(mac![3]).toContain("Cancel");
    expect(view.get("[role=progressbar]").getAttribute("aria-valuenow")).toBe("43");
    // The cloud: what sends somewhere, with whether a key is set; a recipient not approved says so and offers Approve….
    expect(cloud).toHaveLength(4);
    expect(cloud![0]).toContain("KEY SET");
    expect(cloud![0]).toContain("at most $0.040 a request");
    expect(cloud![1]).toContain("NOT APPROVED");
    expect(cloud![1]).toContain("sends to remote-fill.example.org");
    expect(cloud![1]).toContain("Approve…");
    expect(cloud![2]).toContain("NO KEY");
    expect(cloud![3]).toContain("READY");
    expectShownAsText(view);
    // How to add: the config and the env file, by hand; nothing to type a key into.
    click(button(view, "How to add"));
    expect(view.get(".models-help").textContent).toContain("key_env");
    expect(view.get(".models-help").textContent).toContain("env file");
    expect(view.all("input")).toHaveLength(0);
    view.unmount();
  });

  it("never shows a cloud backend in the pass colour unless the list says its recipient takes all it sends", async () => {
    // Approved in part: the judge sends pictures and evidence too (the fixture's alpha-2).
    const part = { ...EGRESS, recipients: EGRESS.recipients.map((row) => (row.key === "2@r1" ? { ...row, approved: ["prompts"] } : row)) };
    const { client } = hosted(MODELS, () => Promise.resolve(part));
    const view = render(<Models client={client} />);
    await settle();
    const judge = panels(view)[1]![3]!;
    expect(judge).toContain("APPROVED IN PART");
    expect(judge).toContain("isn't approved for your pictures · the judge's evidence");
    expect(judge).toContain("Approve…");
    expect(view.all(".models-panel .model-tag--pass").map((tag) => tag.closest(".model-row")?.getAttribute("data-name"))).toEqual(["tiny", "cloud-fill"]);
    view.unmount();
    // A list that cannot be read: no cloud backend is said to be ready.
    let refuse: ((error: Error) => void) | undefined;
    const unread = hosted(MODELS, () => new Promise((_, no) => (refuse = no)));
    const reading = render(<Models client={unread.client} />);
    await settle();
    const tags = () => reading.all(".models-panel")[1]!.querySelectorAll(".model-row:not(.model-row--another)");
    const said = () => Array.from(tags()).map((row) => Array.from(row.querySelectorAll(".model-tag")).map((tag) => tag.textContent).join(" + "));
    expect(said()).toEqual(["KEY SET + CHECKING", "CHECKING", "NO KEY + CHECKING", "CHECKING"]);
    refuse?.(new Error("the config file cannot be read"));
    await settle();
    expect(said()).toEqual(["KEY SET + NOT KNOWN", "NOT KNOWN", "NO KEY + NOT KNOWN", "NOT KNOWN"]);
    expect(reading.all(".models-panel:nth-child(2) .model-tag--pass")).toHaveLength(0);
    expect(reading.text()).toContain("Where pictures go could not be read: the config file cannot be read");
    reading.unmount();
  });

  it("gets, cancels and removes through the host, Remove asking first and its refusal said on the row", async () => {
    const { client, request, poll } = hosted();
    const view = render(<Models client={client} />);
    await settle();
    // An install's progress is asked every 250 ms, with no back-off.
    expect(poll.mock.calls[0]?.[3]).toEqual({ backoff: false });
    click(button(view, "Get"));
    click(button(view, "Cancel"));
    click(button(view, "Remove"));
    await settle();
    expect(request.mock.calls.some(([method]) => method === "DELETE")).toBe(false);
    expect(view.get(".model-row__below").textContent).toContain("Remove tiny? Its files are deleted.");
    click(button(view, "Remove tiny"));
    await settle();
    const asked = request.mock.calls.map(([method, path]) => `${method} ${path}`);
    expect(asked).toContain("POST /api/models/pocket/get");
    expect(asked).toContain("POST /api/models/depth/cancel");
    expect(asked).toContain("DELETE /api/models/tiny");
    // Busy: the host's words, on the model's row, and the model stays.
    expect(view.get(".model-row__below [role=alert]").textContent).toBe("tiny is in use by a run going, so it was not removed");
    expect(panels(view)[0]![2]).toContain("READY");
    view.unmount();
  });

  it("offers Cancel only for this host's own install, counting files when the host gives no bytes", async () => {
    const theirs = { models: [{ name: "pocket", title: "Pocket", bytes: 5596, files: 3, state: "not_installed", files_done: 1, sign_in: "none" }] };
    const { client } = hosted(theirs);
    const view = render(<Models client={client} />);
    await settle();
    const row = view.get(".models-panel .model-row");
    expect(row.textContent).toContain("1 of 3 files");
    expect(row.textContent).toContain("being installed by another whizbang");
    expect(row.querySelectorAll("button")).toHaveLength(0);
    view.unmount();
  });

  it("reads the allowance since the last reset and the cap of one call, read-only, and resets only with the amount and the word reset", async () => {
    const { client, request, settled } = hosted();
    const view = render(<Models client={client} />);
    await settle();
    const row = view.get(".allowance-row");
    expect(row.textContent).toContain("$2.48 spent since 2026-11-02");
    expect(row.textContent).toContain("$7.52 left of $10.00");
    expect(view.get(".allowance-row__cap").textContent).toBe("Per run$1.50");
    expect(view.get(".allowance-row__cap").getAttribute("title")).toContain("whizbang.toml");
    expect(view.text()).not.toContain("this month");
    click(button(view, "Change the allowance"));
    const dialog = view.get("[role=dialog]");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.textContent).toContain("This starts a new count");
    expect(dialog.textContent).toContain("$2.48 spent so far closes");
    expect(dialog.textContent).toContain("Runs already going keep what they hold, under the count they started in.");
    expect(document.activeElement?.id).toBe("allowance-amount");
    const start = () => view.get<HTMLButtonElement>(".allowance-dialog__start");
    expect(start().disabled).toBe(true);
    input(view.get<HTMLInputElement>("#allowance-amount"), "20");
    expect(start().disabled).toBe(true);
    expect(view.get(".allowance-dialog__why").textContent).toBe("Type the word reset to confirm.");
    input(view.get<HTMLInputElement>("#allowance-word"), "Reset");
    expect(start().disabled).toBe(true);
    input(view.get<HTMLInputElement>("#allowance-word"), "reset");
    input(view.get<HTMLInputElement>("#allowance-amount"), "12,50");
    expect(start().disabled).toBe(true);
    input(view.get<HTMLInputElement>("#allowance-amount"), "20");
    expect(start().textContent).toBe("Start a new count at $20.00");
    expect(request.mock.calls.some(([, path]) => path === "/api/spend/reset")).toBe(false);
    click(start());
    await settle();
    expect(request).toHaveBeenCalledWith("POST", "/api/spend/reset", { allowance: "20", confirm: "reset" });
    expect(view.get("[role=status]").textContent).toBe("A new count started: the allowance is $20.00 from now on.");
    expect(view.all("[role=dialog]")).toHaveLength(0);
    // The top bar's allowance is read again.
    expect(settled).toHaveBeenCalled();
    view.unmount();
  });

  it("opens where the address says: the allowance's dialog, or a backend's row", async () => {
    const { client } = hosted();
    const view = render(<Models client={client} focus={{ kind: "allowance" }} />);
    await settle();
    expect(view.get("[role=dialog]").textContent).toContain("Change the allowance");
    // Escape shuts it.
    act(() => {
      view.get("[role=dialog]").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(view.all("[role=dialog]")).toHaveLength(0);
    view.unmount();
    const there = render(<Models client={client} focus={{ kind: "backend", capability: "segment", backend: "local-seg" }} />);
    await settle();
    const focused = there.get(".model-row--focused");
    expect(focused.getAttribute("data-name")).toBe("tiny");
    expect(document.activeElement).toBe(focused);
    there.unmount();
  });

  it("is the page of #/models", () => {
    expect(page.takes({ name: "models" })).toBe(true);
    expect(page.takes({ name: "models", focus: { kind: "allowance" } })).toBe(true);
    expect(page.takes({ name: "history", query: new URLSearchParams() })).toBe(false);
  });

  it("reads each model's state and line, and what an allowance is", () => {
    expect(stateOf({ name: "a", state: "out_of_date", sign_in: "none" })).toEqual({ kind: "get" });
    expect(stateOf({ name: "a", state: "damaged" })).toEqual({ kind: "damaged" });
    expect(stateOf({ name: "a", state: "not_for_this_platform", why: "it does not run here" })).toEqual({ kind: "not-set-up" });
    expect(lineOf({ name: "a", state: "not_for_this_platform", why: "it does not run here" }, [])).toBe("it does not run here");
    expect(stateOf({ name: "a", state: "not_installed", sign_in: "not_here" })).toEqual({ kind: "not-set-up" });
    expect(lineOf({ name: "a", state: "not_installed", sign_in: "not_here" }, [])).toContain("does not read");
    expect(lineOf({ name: "a", title: "A", state: "not_installed", last: { ended: "cancelled", why: "the install was cancelled" } }, [])).toBe("A · the install was cancelled");
    expect(stateOf({ name: "a", bytes: 1000, files: 2, files_done: 1, bytes_done: 250, install: "installing" })).toEqual({ kind: "installing", done: 250, of: 1000, unit: "bytes" });
    expect(["20", "12.50", "0.000001"].every(isAllowance)).toBe(true);
    expect(["", "-1", "12,50", "1.0000001", "1e3", " 20"].some(isAllowance)).toBe(false);
  });
});

describe("a model's row", () => {
  it("renders ready, get, installing, key set, no key, not approved and not set up, each with its one action", () => {
    const onGet = vi.fn();
    const onApprove = vi.fn();
    const ready = render(<ModelRow name="SAM3" line="finds things you name" size={3_400_000_000} state={{ kind: "ready" }} onRemove={() => undefined} />);
    expect(ready.text()).toBe("SAM3finds things you name3.4 GBREADYRemove");
    const get = render(<ModelRow name="tiny" line={HOSTILE} size={1_000} state={{ kind: "get" }} onGet={onGet} />);
    expectShownAsText(get);
    click(get.get("button"));
    expect(onGet).toHaveBeenCalled();
    const installing = render(<ModelRow name="SAM3" line="x" state={{ kind: "installing", done: 3, of: 4, unit: "files" }} onCancel={() => undefined} />);
    expect(installing.text()).toContain("3 of 4 files");
    expect(installing.get("[role=progressbar]").getAttribute("aria-valuenow")).toBe("75");
    expect(installing.get("button").textContent).toBe("Cancel");
    const bytes = render(<ModelRow name="pocket" line="x" state={{ kind: "installing", done: 600, of: 5596, unit: "bytes" }} />);
    expect(bytes.text()).toContain("600 B of 5.6 KB");
    expect(bytes.all("button")).toHaveLength(0);
    const keySet = render(<ModelRow name="Gemini" line="judges · ~$0.002 a check" state={{ kind: "key-set" }} />);
    expect(keySet.text()).toBe("Geminijudges · ~$0.002 a checkKEY SET");
    const noKey = render(<ModelRow name="Claude" line="judges" state={{ kind: "no-key" }} onHowToAdd={() => undefined} />);
    expect(noKey.text()).toBe("ClaudejudgesNO KEYHow to add");
    const notApproved = render(<ModelRow name="remote-fill" line="fill" state={{ kind: "ready" }} approval="none" onApprove={onApprove} />);
    expect(notApproved.text()).toBe("remote-fillfillNOT APPROVEDApprove…");
    click(notApproved.get("button"));
    expect(onApprove).toHaveBeenCalled();
    // A key set, its recipient approved in part: the key's tag is not in the pass colour.
    const part = render(<ModelRow name="cloud-fill" line="fill" state={{ kind: "key-set" }} approval="part" onApprove={onApprove} />);
    expect(part.text()).toBe("cloud-fillfillKEY SETAPPROVED IN PARTApprove…");
    expect(part.all(".model-tag--pass")).toHaveLength(0);
    const unknown = render(<ModelRow name="cloud-fill" line="fill" state={{ kind: "key-set" }} approval="unknown" onApprove={onApprove} />);
    expect(unknown.text()).toBe("cloud-fillfillKEY SETNOT KNOWN");
    expect(unknown.all(".model-tag--pass")).toHaveLength(0);
    part.unmount();
    unknown.unmount();
    const notSetUp = render(<ModelRow name="OpenAI" line="judges" state={{ kind: "not-set-up" }} />);
    expect(notSetUp.text()).toBe("OpenAIjudgesNOT SET UP");
    for (const one of [ready, get, installing, bytes, keySet, noKey, notApproved, notSetUp]) one.unmount();
  });
});

describe("the allowance row", () => {
  it("says what is spent since the last reset and what is left of the allowance, over a bar, with Change the allowance", () => {
    const onChange = vi.fn();
    const view = render(<AllowanceRow spend={SPEND} onChange={onChange} />);
    expect(view.get(".allowance-row__figures").textContent).toBe("$2.48 spent since 2026-11-02$7.52 left of $10.00");
    expect(view.get("[role=meter]").getAttribute("aria-valuenow")).toBe("25");
    click(view.get(".allowance-row__change"));
    expect(onChange).toHaveBeenCalled();
    // Spent past the allowance: nothing is left, and the bar is full.
    view.rerender(<AllowanceRow spend={{ ...SPEND, allowance: 1, left: 0, since_ms: null, counted: { exactly: false, sum: { usd: 3 } } }} />);
    expect(view.get(".allowance-row__figures").textContent).toBe("at least $3.00 spent in this store$0.000 left of $1.00");
    expect(view.get("[role=meter]").getAttribute("aria-valuenow")).toBe("100");
    // No allowance yet, and no cap.
    view.rerender(<AllowanceRow spend={{ ...SPEND, epoch: 0, allowance: null, call_cap: null }} />);
    expect(view.text()).toContain("No allowance yet: every paid run is refused until one is set.");
    expect(view.get(".allowance-row__cap").textContent).toBe("Per runno cap");
    view.unmount();
  });
});
