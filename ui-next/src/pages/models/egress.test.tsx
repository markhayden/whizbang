// @vitest-environment happy-dom
// Where pictures go on Models (plan mU, task B8; frames D3.5 and D3.5b; owner decision
// O1-92): Approve… and Revoke through the host's review, the dialog's lines (the account as
// the engine prints it, where the recipient forwards, the runs going, which a change never
// cancels), a confirmation that sends the review's id alone, and each refusal said in the
// host's words with a fresh review asked for. The dialog is modal: aria-modal, the focus
// kept inside, Escape, and the focus given back to its opener (the review of pull request 352, F5). A long
// address is shown whole without a pointer (F8).
import { act } from "preact/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type Client } from "../../api/client";
import { approvalOf, listedOf, rowOfBackend } from "../../api/egress";
import { ApproveDialog } from "../../components/ApproveDialog";
import { Recipients } from "../../components/Recipients";
import { click, expectShownAsText, HOSTILE, render } from "../../test/render";
import { Models } from "./Models";

const LONG = "https://generativelanguage.googleapis.com";
const FILL = { key: "0@r1", origin: "https://fill.example.org", account: null, upstreams: [], approved: ["source_images", "derived_images"], table: { name: "fill", upstreams: [], classes: ["source_images", "derived_images"] }, senders: [{ capability: "fill", backend: "cloud-fill", sends: ["source_images", "derived_images"] }] };
const REMOTE = { key: "1@r1", origin: "https://remote-fill.example.org", account: "acct...", upstreams: [], approved: [], table: null, senders: [{ capability: "fill", backend: "remote-fill", sends: ["source_images", "derived_images"] }] };
const NAMED = { key: "2@r1", origin: LONG, account: null, upstreams: [], approved: [], table: { name: HOSTILE, upstreams: [], classes: [] }, senders: [] };
const GOING = [{ run: "r-7", action: "remove_prompt" }];

function reviewed(key: string) {
  const row = [FILL, REMOTE].find((one) => one.key.split("@")[0] === key.split("@")[0])!;
  return {
    review: `id-${key}`,
    expires_in_s: 600,
    recipient: { origin: row.origin, account: row.account, upstreams: ["https://up.example.org"] },
    classes: row.senders[0]!.sends,
    table: row.table,
    replaces_upstreams: false,
    senders: row.senders,
    runs_going: GOING,
  };
}

type Answer = (body: unknown) => Promise<unknown>;

function hosted(answers: Partial<Record<string, Answer>> = {}) {
  let list: unknown = { recipients: [FILL, REMOTE, NAMED], runs_going: GOING };
  const request = vi.fn((method: string, path: string, body?: unknown) => {
    const answer = answers[`${method} ${path}`];
    if (answer) return answer(body);
    if (path === "/api/egress") return Promise.resolve(list);
    if (path === "/api/egress/review") return Promise.resolve(reviewed((body as { recipient: string }).recipient));
    if (path === "/api/egress/approve" || path === "/api/egress/revoke")
      return Promise.resolve({ saved: path.endsWith("approve") ? "approved" : "revoked", said: "Saved. Runs started from now on use it; runs going finish as they began. The config as it was is kept as play.toml.replaced-1.", runs_going: GOING });
    if (path === "/api/backends") return Promise.resolve({ backends: [{ capability: "fill", name: "remote-fill", local: false, access: "no_key_needed" }] });
    if (path === "/api/spend") return Promise.resolve({ epoch: 1, allowance: 10, since_ms: null, counted: { exactly: true, sum: { usd: 0 } }, left: 10, call_cap: null, config: "play.toml" });
    return Promise.reject(new Error(`unexpected ${method} ${path}`));
  });
  const poll = vi.fn((_: unknown, next: (answer: unknown) => unknown) => {
    void Promise.resolve().then(() => next({ models: [] }));
    return () => undefined;
  });
  return {
    client: { request, poll, settled: vi.fn() } as unknown as Client,
    request,
    setList: (next: unknown) => {
      list = next;
    },
  };
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const calls = (request: ReturnType<typeof hosted>["request"], path: string) => request.mock.calls.filter(([, called]) => called === path).map(([, , body]) => body);
const key = (element: Element, name: string, shift = false) =>
  act(() => {
    element.dispatchEvent(new KeyboardEvent("keydown", { key: name, shiftKey: shift, bubbles: true }));
  });

describe("where pictures go on models", () => {
  it("approves through the host's review: the dialog's account, forwards-to and runs-going lines, and the review's id alone sent", async () => {
    const { client, request } = hosted();
    const view = render(<Models client={client} />);
    await settle();
    // Approve… is on the recipient a backend asks for; one no backend sends to is NOT APPROVED with none.
    const rows = view.all(".recipients tbody tr").map((row) => (row.textContent ?? "").replace(/\s+/g, " "));
    expect(rows[0]).toContain("APPROVEDRevoke");
    expect(rows[1]).toContain("remote-fill.example.org");
    expect(rows[1]).toContain("account acct...");
    expect(rows[1]).toContain("would receive your pictures · pictures whizbang made");
    expect(rows[1]).toContain("Approve…");
    expect(rows[2]).toContain("NOT APPROVED");
    expect(rows[2]).not.toContain("Approve…");
    expectShownAsText(view);
    const opener = view.get<HTMLButtonElement>("[aria-label='Approve… remote-fill.example.org']");
    opener.focus();
    click(opener);
    await settle();
    expect(calls(request, "/api/egress/review")).toEqual([{ recipient: "1@r1" }]);
    const dialog = view.get("[role=dialog]");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const facts = view.all(".approve__fact").map((fact) => fact.textContent);
    expect(facts).toEqual(["Addresshttps://remote-fill.example.org", "Used byfill (remote-fill)", "Accountacct...", "Forwards tohttps://up.example.org"]);
    expect(view.get(".approve__going").textContent).toBe("Runs going: remove_prompt r-7. Each finishes under the approvals it started with; this changes only runs started from now on.");
    // The classes are what the approval sets: shown ticked, and fixed.
    const boxes = view.all<HTMLInputElement>(".approve__box");
    expect(boxes.map((box) => [box.checked, box.disabled])).toEqual([
      [true, true],
      [true, true],
    ]);
    expect(view.get(".approve__file").textContent).toBe("saved to play.toml");
    // It opens on Not now, so a stray Enter approves nothing; the page behind it is inert.
    expect(document.activeElement?.textContent).toBe("Not now");
    expect(view.get(".models-page__panels").hasAttribute("inert")).toBe(true);
    click(view.get(".approve__buttons .button--main"));
    await settle();
    // Only the review's id: never classes, an origin or an account the page could name.
    expect(calls(request, "/api/egress/approve")).toEqual([{ review: "id-1@r1" }]);
    expect(view.all("[role=dialog]")).toHaveLength(0);
    expect(view.get("[role=status]").textContent).toContain("runs going finish as they began");
    view.unmount();
  });

  it("revokes only an approved recipient, naming the runs going and saying a revoke cancels none", async () => {
    const { client, request } = hosted();
    const view = render(<Models client={client} />);
    await settle();
    expect(view.all(".recipients__revoke")).toHaveLength(1);
    click(view.get("[aria-label='Revoke fill']"));
    await settle();
    expect(calls(request, "/api/egress/review")).toEqual([{ recipient: "0@r1" }]);
    expect(view.get(".approve__title").textContent).toBe("Stop sending to fill?");
    expect(view.get(".approve__going").textContent).toBe("Runs going: remove_prompt r-7. They keep their approval and finish; a revoke cancels none.");
    expect(view.all<HTMLInputElement>(".approve__box").map((box) => box.checked)).toEqual([false, false]);
    click(view.get(".approve__buttons .button--main"));
    await settle();
    expect(calls(request, "/api/egress/revoke")).toEqual([{ review: "id-0@r1" }]);
    expect(calls(request, "/api/egress/approve")).toEqual([]);
    view.unmount();
  });

  it("shuts the dialog on a stale refusal, reads the list again and has the recipient picked again, reviewing nothing by itself", async () => {
    const stale = "the config changed since it was reviewed, and nothing was saved; review again";
    const { client, request, setList } = hosted({ "POST /api/egress/approve": () => Promise.reject(new ApiError(409, stale)) });
    const view = render(<Models client={client} />);
    await settle();
    const opener = view.get<HTMLButtonElement>("[aria-label='Approve… remote-fill.example.org']");
    opener.focus();
    click(opener);
    await settle();
    // While the host is asked, the focus stays in the dialog: the button is off, not disabled.
    const main = view.get<HTMLButtonElement>(".approve__buttons .button--main");
    main.focus();
    // Another place now holds what looks the same: a review by place would land on it.
    setList({ recipients: [FILL, { ...REMOTE, key: "1@r2", account: "acct...", upstreams: ["https://other.example.org"] }, NAMED], runs_going: [] });
    click(main);
    expect(main.getAttribute("aria-disabled")).toBe("true");
    expect(main.disabled).toBe(false);
    expect(view.get("[role=dialog]").contains(document.activeElement)).toBe(true);
    await settle();
    await settle();
    expect(view.all("[role=dialog]")).toHaveLength(0);
    const said = view.get(".models-page__problem[role=alert]");
    expect(said.textContent).toBe(`${stale} The config changed since you opened this, so nothing was saved: pick the recipient again.`);
    expect(document.activeElement).toBe(said);
    // The list was read again, and nothing was reviewed or approved after the refusal.
    expect(request.mock.calls.filter(([method, path]) => method === "GET" && path === "/api/egress")).toHaveLength(2);
    expect(calls(request, "/api/egress/review")).toEqual([{ recipient: "1@r1" }]);
    expect(calls(request, "/api/egress/approve")).toEqual([{ review: "id-1@r1" }]);
    // Picked again, by the person, from the list as it reads now.
    click(view.get("[aria-label='Approve… remote-fill.example.org']"));
    await settle();
    expect(calls(request, "/api/egress/review")).toEqual([{ recipient: "1@r1" }, { recipient: "1@r2" }]);
    expect(view.all(".models-page__problem")).toHaveLength(0);
    view.unmount();
  });

  it("shows plainly a revoke of a recipient approved for nothing, classes the route does not take, and a config it cannot save", async () => {
    const words = [
      [400, "the request's body holds a field this route does not take"],
      [422, "the config file is a symbolic link; edit it by hand (a save here would put a file in the link's place)"],
      [422, "the config's folder cannot make a hard link (unsupported), which saving the config without ever overwriting a file needs, so nothing was saved and the config is as it was; edit the config by hand"],
      [500, "the config could not be saved, nor put back (permission denied): the config is not at its place; it is kept as play.toml.replaced-1 beside it; move it back by hand"],
    ] as const;
    for (const [status, said] of words) {
      const { client, request } = hosted({ "POST /api/egress/revoke": () => Promise.reject(new ApiError(status, said)) });
      const view = render(<Models client={client} />);
      await settle();
      click(view.get("[aria-label='Revoke fill']"));
      await settle();
      click(view.get(".approve__buttons .button--main"));
      await settle();
      // Said on the dialog, which offers Not now alone: the review served once.
      expect(view.get(".approve__problem").textContent).toBe(said);
      expect(view.get(".approve__buttons .button--main").getAttribute("aria-disabled")).toBe("true");
      click(view.get(".approve__buttons .button--main"));
      await settle();
      expect(calls(request, "/api/egress/revoke")).toEqual([{ review: "id-0@r1" }]);
      view.unmount();
    }
    // A revoke of a recipient approved for nothing, and a review of a key of an older list,
    // are refused 409: said in the host's words, and the recipient is picked again.
    for (const [route, said] of [
      ["POST /api/egress/revoke", "the config approves this recipient for nothing already"],
      ["POST /api/egress/review", "the config's list holds no recipient of that key now; fetch the list again"],
    ] as const) {
      const { client } = hosted({ [route]: () => Promise.reject(new ApiError(409, said)) });
      const view = render(<Models client={client} />);
      await settle();
      click(view.get("[aria-label='Revoke fill']"));
      await settle();
      if (view.all("[role=dialog]").length > 0) click(view.get(".approve__buttons .button--main"));
      await settle();
      expect(view.all("[role=dialog]")).toHaveLength(0);
      expect(view.get(".models-page__problem[role=alert]").textContent).toContain(said);
      view.unmount();
    }
  });

  it("never reopens a dialog the person shut while the host was asked", async () => {
    let answer: ((value: unknown) => void) | undefined;
    const { client } = hosted({ "POST /api/egress/review": () => new Promise((done) => (answer = done)) });
    const view = render(<Models client={client} />);
    await settle();
    click(view.get("[aria-label='Approve… remote-fill.example.org']"));
    click(view.get(".approve__buttons .button--second"));
    answer?.(reviewed("1@r1"));
    await settle();
    expect(view.all("[role=dialog]")).toHaveLength(0);
    view.unmount();
  });

  it("opens the review of the recipient a backend sends to when the address says approve", async () => {
    const { client, request } = hosted();
    const view = render(<Models client={client} focus={{ kind: "approve", capability: "fill", backend: "remote-fill" }} />);
    await settle();
    await settle();
    expect(calls(request, "/api/egress/review")).toEqual([{ recipient: "1@r1" }]);
    expect(view.get(".approve__title").textContent).toBe("Send pictures to remote-fill.example.org?");
    view.unmount();
  });

  it("leaves a newer dialog open when a stale refusal of an earlier review comes late", async () => {
    let refuse: (error: unknown) => void = () => undefined;
    const { client, request } = hosted({
      "POST /api/egress/review": (body) =>
        (body as { recipient: string }).recipient === "1@r1"
          ? new Promise((_, reject) => {
              refuse = reject;
            })
          : Promise.resolve(reviewed("0@r1")),
    });
    const view = render(<Models client={client} />);
    await settle();
    click(view.get("[aria-label='Approve… remote-fill.example.org']"));
    await settle();
    // Not now while the first review is asked; then another recipient's review is opened.
    click(view.all<HTMLButtonElement>(".approve__buttons button").find((button) => button.textContent === "Not now")!);
    click(view.get("[aria-label='Revoke fill']"));
    await settle();
    expect(view.get(".approve__title").textContent).toBe("Stop sending to fill?");
    refuse(new ApiError(409, "the config changed since it was reviewed, and nothing was saved; review again"));
    await settle();
    expect(view.get(".approve__title").textContent).toBe("Stop sending to fill?");
    expect(view.all(".models-page__problem")).toHaveLength(0);
    expect(calls(request, "/api/egress/review")).toEqual([{ recipient: "1@r1" }, { recipient: "0@r1" }]);
    view.unmount();
  });

  it("reads the list defensively, and a backend's approval only from what the list says it sends", () => {
    const listed = listedOf({ recipients: [FILL, REMOTE, { key: 3 }, { key: "9@r1", approved: ["everything", "prompts"], senders: [{ capability: "x" }] }], runs_going: [{ run: 1 }, { run: "r-1" }] });
    expect(listed.recipients.map((row) => row.key)).toEqual(["0@r1", "1@r1", "9@r1"]);
    expect(listed.recipients[2]!.approved).toEqual(["prompts"]);
    expect(listed.recipients[2]!.senders).toEqual([]);
    expect(listed.going).toEqual([{ run: "r-1", action: "" }]);
    expect(rowOfBackend(listed, "fill", "remote-fill")?.key).toBe("1@r1");
    expect(approvalOf(listed, false, "fill", "cloud-fill")).toBe("all");
    expect(approvalOf(listed, false, "fill", "remote-fill")).toBe("none");
    // Approved for less than it sends (alpha-2 of the fixture: your words only, for a judge that sends pictures too).
    const part = listedOf({ recipients: [{ ...REMOTE, approved: ["prompts"], senders: [{ capability: "judge", backend: "alpha-2", sends: ["source_images", "prompts", "evidence"] }] }] });
    expect(approvalOf(part, false, "judge", "alpha-2")).toBe("part");
    // Failing closed: no list yet, a list that could not be read, a backend it names nowhere, sends not known.
    expect(approvalOf(null, false, "fill", "cloud-fill")).toBe("checking");
    expect(approvalOf(listed, true, "fill", "cloud-fill")).toBe("unknown");
    expect(approvalOf(listed, false, "judge", "nowhere")).toBe("unknown");
    expect(approvalOf(listedOf({ recipients: [{ ...FILL, senders: [{ capability: "fill", backend: "cloud-fill", sends: null }] }] }), false, "fill", "cloud-fill")).toBe("unknown");
    // A backend that sends no class: admission still needs its recipient approved for something.
    const empty = (approved: string[]) => listedOf({ recipients: [{ ...REMOTE, approved, senders: [{ capability: "fill", backend: "remote-fill", sends: [] }] }] });
    expect(approvalOf(empty([]), false, "fill", "remote-fill")).toBe("none");
    expect(approvalOf(empty(["prompts"]), false, "fill", "remote-fill")).toBe("all");
  });
});

describe("the approve dialog as a modal", () => {
  it("keeps the focus inside, shuts on Escape and gives the focus back to its opener", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const onCancel = vi.fn();
    const view = render(<ApproveDialog modal recipient="Google" said="why" address={LONG} usedBy="checks" classes={[{ name: "prompts", on: true }]} note="note" file="play.toml" onCancel={onCancel} />);
    const dialog = view.get("[role=dialog]");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const buttons = view.all<HTMLButtonElement>(".approve__buttons button");
    // It opens on Not now; everything beside it is inert.
    expect(document.activeElement).toBe(buttons[0]);
    expect(opener.hasAttribute("inert")).toBe(true);
    // Tab from the last goes to the first; Shift+Tab from the first to the last.
    buttons[1]!.focus();
    key(dialog, "Tab");
    expect(document.activeElement).toBe(buttons[0]);
    key(dialog, "Tab", true);
    expect(document.activeElement).toBe(buttons[1]);
    key(dialog, "Escape");
    expect(onCancel).toHaveBeenCalled();
    view.unmount();
    expect(opener.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(opener);
    opener.remove();
    // Not modal (the gallery's board): no aria-modal, and the focus is left where it is.
    const board = render(<ApproveDialog recipient="Google" said="why" address={LONG} usedBy="checks" classes={[]} note="note" file="play.toml" />);
    expect(board.get("[role=dialog]").getAttribute("aria-modal")).toBeNull();
    board.unmount();
  });

  it("shows a long address whole without a pointer", () => {
    const view = render(<Recipients recipients={[{ name: "Google", address: LONG, classes: ["prompts"], usedBy: "judge", approved: false }]} />);
    const whole = view.get<HTMLButtonElement>(".recipients__whole");
    expect(whole.textContent).toBe(LONG);
    expect(whole.getAttribute("aria-expanded")).toBe("false");
    click(whole);
    expect(whole.getAttribute("aria-expanded")).toBe("true");
    expect(whole.className).toContain("recipients__whole--open");
    view.unmount();
  });
});
