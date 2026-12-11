// @vitest-environment happy-dom
// App · the shell, Quit (plan mU, task B9b; frames D3b.3 and D3b.3b): the dialog's keys and
// focus (it opens on the button that keeps playing, Tab stays inside, Escape shuts it and gives
// the focus back), what it says of the runs going and what quitting would leave, and the page
// after quitting.
import { act } from "preact/test-utils";
import { describe, expect, it, vi } from "vitest";
import type { Client } from "../../api/client";
import type { Hello, Polled } from "../../api/types";
import { click, render } from "../../test/render";
import { accountingOf, goingOf, readGoing, type Accounting } from "./quit";
import { QuitDialog, Stopped, useQuit } from "./QuitDialog";

const IMAGE = `sha256:${"ab".repeat(32)}`;
const HELLO: Hello = { version: "0.1.0", kits: [{ id: "squint", name: "Squint", tasks: [{ name: "check", title: "Check an edit", kind: "loop" }] }] };

const POLLED: Polled = {
  run: "r1",
  state: "running",
  events: [
    { seq: 1, at_ms: 1, message: "", event: { kind: "step_started", step: "judging", action: "judge" } },
    { seq: 2, at_ms: 2, message: "", event: { kind: "answered", capability: "judge", backend: "haiku", model: "m", ms: 10, ended: "ok" } },
    { seq: 3, at_ms: 3, message: "", event: { kind: "answered", capability: "judge", backend: "haiku", model: "m", ms: 10, ended: "ok" } },
  ],
  next: 4,
  skipped: 0,
  arguments: { candidate: IMAGE, brief: "a pool" },
  spent: 0.002,
  reserved: 0.009,
};

const GOING: Accounting = accountingOf([goingOf({ run: "r1", action: "check", started_ms: 0 }, POLLED, HELLO)]);

const fake = { blobUrl: vi.fn(() => Promise.resolve("blob:x")) } as unknown as Client;

function key(target: EventTarget, name: string, shift = false) {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: name, shiftKey: shift, bubbles: true, cancelable: true }));
  });
}

describe("Quit", () => {
  it("counts each run going, where it is, what it was charged and what it holds unanswered", async () => {
    expect(GOING.going[0]).toMatchObject({ title: "Check an edit", step: "judging", answered: 2, picture: IMAGE, spent: 0.002 });
    expect(GOING.held).toBeCloseTo(0.007);
    expect(GOING.charged).toBeCloseTo(0.002);
    // Read one request at a time: the open runs, then each run.
    const asked: string[] = [];
    const client = {
      openRuns: () => Promise.resolve([{ run: "r1", action: "check", started_ms: 0, state: "running" }]),
      request: (_method: string, path: string) => {
        asked.push(path);
        return Promise.resolve(POLLED);
      },
    } as unknown as Client;
    expect((await readGoing(client, HELLO)).going).toHaveLength(1);
    expect(asked).toEqual(["/api/runs/r1?after=0"]);
  });

  it("opens on the button that keeps playing, keeps Tab inside, and shuts on Escape giving the focus back", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const onCancel = vi.fn();
    const onQuit = vi.fn();
    const view = render(<QuitDialog client={fake} accounting={GOING} now={14_000} onQuit={onQuit} onCancel={onCancel} />);
    const dialog = view.get('[role="alertdialog"]');
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.getElementById(dialog.getAttribute("aria-labelledby")!)?.textContent).toBe("Quit whizbang?");
    expect(view.text()).toContain("This stops the playground on this Mac and frees the store. One run is still going; quitting cancels it.");
    expect(view.text()).toContain("Check an edit");
    expect(view.text()).toContain("judging · 2 calls answered · 14.0 s so far");
    expect(view.text()).toContain("ends as cancelled, kept in History");
    expect(view.text()).toContain("held; charged at its most if it never answers");
    const wait = view.get<HTMLButtonElement>(".quit-dialog__safe");
    const quit = view.get<HTMLButtonElement>(".quit-dialog__quit");
    expect(wait.textContent).toBe("Wait for it");
    expect(quit.textContent).toBe("Cancel the run and quit");
    expect(document.activeElement).toBe(wait);
    // Tab from the last goes round to the first, Shift+Tab from the first to the last.
    quit.focus();
    key(quit, "Tab");
    expect(document.activeElement).toBe(wait);
    key(wait, "Tab", true);
    expect(document.activeElement).toBe(quit);
    // The page behind it takes no focus while it is open.
    expect(opener.closest("[inert]") ?? opener.hasAttribute("inert")).toBeTruthy();
    key(quit, "Escape");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onQuit).not.toHaveBeenCalled();
    view.unmount();
    expect(opener.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("says nothing is running when nothing is, and Quit is the plain word; while quitting, Escape does not shut it", () => {
    const onCancel = vi.fn();
    const view = render(<QuitDialog client={fake} accounting={accountingOf([])} quitting onQuit={() => undefined} onCancel={onCancel} />);
    expect(view.text()).toContain("Nothing is running.");
    expect(view.get(".quit-dialog__quit").textContent).toBe("Quitting…");
    key(view.get('[role="alertdialog"]'), "Escape");
    expect(onCancel).not.toHaveBeenCalled();
    view.unmount();
  });

  it("after quitting, says it stopped, what it cancelled and charged, what stays unresolved, and how to start again", () => {
    const view = render(<Stopped accounting={GOING} />);
    expect(view.get("h1").textContent).toBe("Stopped. You can close this tab.");
    expect(view.text()).toContain("The store is free for the command line again.");
    expect(view.text()).toContain("Cancelled");
    expect(view.text()).toContain("Check an edit");
    expect(view.text()).toContain("charged at its most; what was billed isn't known");
    expect(view.text()).toContain("whizbang play");
    view.unmount();
  });

  it("is not pressed before what it would cancel has been read, and a second press sends nothing more", async () => {
    let listed: (runs: unknown[]) => void = () => undefined;
    let answer: (value: { stopping: boolean }) => void = () => undefined;
    const client = {
      openRuns: () => new Promise((done) => (listed = done)),
      request: () => Promise.resolve(POLLED),
      quit: vi.fn(() => new Promise((done) => (answer = done))),
      hello: vi.fn(() => Promise.resolve(HELLO)),
      blobUrl: vi.fn(() => Promise.resolve("blob:x")),
    } as unknown as Client & { quit: ReturnType<typeof vi.fn> };
    function Harness() {
      const quit = useQuit(client, HELLO);
      return (
        <div>
          <button type="button" class="ask" onClick={quit.ask}>
            ask
          </button>
          {quit.dialog}
          {quit.stopped}
        </div>
      );
    }
    const view = render(<Harness />);
    click(view.get(".ask"));
    // Not read yet: Quit is off, and a press does nothing.
    const button = () => view.get<HTMLButtonElement>(".quit-dialog__quit");
    expect(view.text()).toContain("Reading what is running…");
    expect(button().disabled).toBe(true);
    click(button());
    expect(client.quit).not.toHaveBeenCalled();
    // Read: one run going. Two presses send one quit.
    await act(async () => {
      listed([{ run: "r1", action: "check", started_ms: 0, state: "running" }]);
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(button().disabled).toBe(false);
    act(() => {
      button().click();
      button().click();
    });
    expect(client.quit).toHaveBeenCalledTimes(1);
    expect(button().disabled).toBe(true);
    expect(button().textContent).toBe("Quitting…");
    await act(async () => {
      answer({ stopping: true });
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(view.text()).toContain("Stopped. You can close this tab.");
    view.unmount();
  });

  it("takes a host that never answers Quit, nor hello, as gone", async () => {
    vi.useFakeTimers();
    try {
      const client = {
        openRuns: () => Promise.resolve([]),
        request: () => Promise.resolve(POLLED),
        quit: vi.fn(() => new Promise(() => undefined)),
        hello: vi.fn(() => new Promise(() => undefined)),
      } as unknown as Client;
      function Harness() {
        const quit = useQuit(client, HELLO, 1_000);
        return (
          <div>
            <button type="button" class="ask" onClick={quit.ask}>
              ask
            </button>
            {quit.dialog}
            {quit.stopped}
          </div>
        );
      }
      const view = render(<Harness />);
      click(view.get(".ask"));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      click(view.get(".quit-dialog__quit"));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_100);
      });
      expect(view.text()).toContain("Stopped. You can close this tab.");
      view.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
