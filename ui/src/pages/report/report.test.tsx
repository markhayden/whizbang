// @vitest-environment happy-dom
// A run's report (plan mU, task B7; frame D3.4): its head from the record, what the page keeps
// beside the evidence (inputs, measurements, the run it continued), the evidence in the
// isolated frame, Copy command, and Export as one page or as a bundle.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Client } from "../../api/client";
import type { RunRecordView } from "../../api/resume";
import type { Hello } from "../../api/types";
import { click, HOSTILE, render } from "../../test/render";
import { Report } from "./Report";
import { eyebrowOf, fileName, measuredOf, momentOf, saidOf } from "./said";

const HELLO = { version: "0.1.0", kits: [{ id: "squint", name: "Squint", tasks: [{ name: "reality-checks", title: "Reality check", kind: "recipe" }] }] } as unknown as Hello;

const RECORD: RunRecordView = {
  run: "r-1",
  action: "reality-checks",
  title: null,
  outcome: "completed",
  start_ms: new Date(2026, 11, 8, 0, 53).getTime(),
  end_ms: new Date(2026, 11, 8, 0, 53).getTime() + 60_200,
  arguments: [],
  inputs: [{ port: "candidate", type: "image", id: `sha256:${"a".repeat(64)}` }],
  outputs: [],
  verdict: { word: "fail", why: HOSTILE, reasons: [] },
  cost: { lines: [], total: 0.043 },
  measurements: [{ name: "transition", value: 0.1234, unit: "" }],
  continued: { run: "r-0", step: "fill", case: "stopped", gone: false },
};

const HTML = `<!doctype html><meta name="task" content="reality-checks"><p>${HOSTILE}</p>`;

async function settle() {
  for (let at = 0; at < 6; at += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

function client(bundle = () => Promise.resolve(new Blob(["tar"]))): Client {
  return {
    request: vi.fn((_: string, path: string) => Promise.resolve(path === "/api/runs/r-1/record" ? RECORD : path === "/api/runs/r-1/command" ? { command: "whizbang squint check reality-checks", config_changed: false } : undefined)),
    blobUrl: vi.fn(() => new Promise(() => undefined)),
    bytes: vi.fn((path: string) => (path.endsWith("/report") ? Promise.resolve(new Blob([HTML], { type: "text/html" })) : bundle())),
  } as unknown as Client;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a report", () => {
  it("shows its head from the record and its evidence in the isolated frame, never in the page", async () => {
    const api = client();
    const view = render(<Report id="r-1" client={api} hello={HELLO} />);
    await settle();
    expect(view.get(".report__eyebrow").textContent).toBe("REPORT · RUN r-1 · 8 Dec 2026, 00:53 · 1 m 00 s · $0.043");
    expect(view.get(".report__title").textContent).toBe("Reality check");
    expect(view.get(".report__tone").className).toContain("tone--copper");
    expect(view.get(".report .badge").textContent).toBe("FAILED");
    expect(view.get(".report__said").textContent).toBe("The check failed: the edit doesn't do what it was asked.");
    const frame = view.get<HTMLIFrameElement>("iframe.isolated-frame");
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.getAttribute("title")).toBe("The report of run r-1");
    expect(view.root.querySelector("img[onerror]")).toBeNull();
    expect(view.text()).not.toContain(HOSTILE);
    expect(api.bytes).toHaveBeenCalledWith("/api/runs/r-1/report");
    // What the page keeps beside the evidence.
    expect(view.get(".report__kept-port").textContent).toBe("candidate");
    expect(view.get(".report__measure").textContent).toBe("edges0.123");
    expect(view.get(".report__continued a").getAttribute("href")).toBe("#/run/r-0/report");
    expect(view.all<HTMLAnchorElement>(".report__links a").map((a) => a.getAttribute("href"))).toEqual(["#/run/r-1", "#/history?task=reality-checks"]);
    view.unmount();
  });

  it("exports the page as one file named by its task, the run as a bundle, and the run's archive", async () => {
    const api = client();
    const created = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:saved");
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    const view = render(<Report id="r-1" client={api} hello={HELLO} />);
    await settle();
    click(view.all<HTMLButtonElement>(".report__actions button").find((one) => one.textContent?.startsWith("Export"))!);
    const items = view.all<HTMLButtonElement>(".export [role=menuitem]");
    expect(items.map((one) => one.querySelector(".export__title")!.textContent)).toEqual(["This page, as one file", "The run, as a bundle", "Export run"]);
    click(items[0]!);
    expect(names).toEqual(["reality-checks-r-1.html"]);
    const page = created.mock.calls[0]![0] as Blob;
    expect(await page.text()).toBe(HTML);
    click(view.all<HTMLButtonElement>(".report__actions button").find((one) => one.textContent?.startsWith("Export"))!);
    click(view.all<HTMLButtonElement>(".export [role=menuitem]")[1]!);
    await settle();
    expect(api.bytes).toHaveBeenCalledWith("/api/runs/r-1/bundle");
    expect(names).toEqual(["reality-checks-r-1.html", "reality-checks-r-1.whizbang-bundle"]);
    expect(view.get(".report__saved").textContent).toBe("Saved reality-checks-r-1.whizbang-bundle.");
    // Export run: the run's archive, its record and outputs, as one .tar.
    click(view.all<HTMLButtonElement>(".report__actions button").find((one) => one.textContent?.startsWith("Export"))!);
    click(view.all<HTMLButtonElement>(".export [role=menuitem]")[2]!);
    expect(view.get(".report__saved").textContent).toBe("Writing the archive…");
    await settle();
    expect(api.bytes).toHaveBeenCalledWith("/api/runs/r-1/export");
    expect(names).toEqual(["reality-checks-r-1.html", "reality-checks-r-1.whizbang-bundle", "reality-checks-r-1.tar"]);
    expect(view.get(".report__saved").textContent).toBe("Saved reality-checks-r-1.tar.");
    view.unmount();
  });

  it("writes one bundle at a time, and says why when the record can't be read", async () => {
    let done: (blob: Blob) => void = () => undefined;
    const api = client(() => new Promise<Blob>((resolve) => (done = resolve)));
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:saved");
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const view = render(<Report id="r-1" client={api} hello={HELLO} />);
    await settle();
    const exportButton = () => view.all<HTMLButtonElement>(".report__actions button").find((one) => one.textContent?.startsWith("Export"))!;
    click(exportButton());
    click(view.all<HTMLButtonElement>(".export [role=menuitem]")[1]!);
    click(exportButton());
    click(view.all<HTMLButtonElement>(".export [role=menuitem]")[1]!);
    expect((api.bytes as ReturnType<typeof vi.fn>).mock.calls.filter((call) => String(call[0]).endsWith("/bundle"))).toHaveLength(1);
    expect(view.get(".report__saved").textContent).toBe("Writing the bundle…");
    done(new Blob(["tar"]));
    await settle();
    expect(view.get(".report__saved").textContent).toBe("Saved reality-checks-r-1.whizbang-bundle.");
    view.unmount();
    const lost = client();
    lost.request = vi.fn(() => Promise.reject(new Error("gone"))) as Client["request"];
    const again = render(<Report id="r-1" client={lost} hello={HELLO} />);
    await settle();
    expect(again.get(".report__problem").textContent).toBe("The run's record couldn't be read, so its head is not shown: Error: gone");
    expect(again.root.querySelector("iframe.isolated-frame")).not.toBeNull();
    again.unmount();
  });

  it("copies its command", async () => {
    const api = client();
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(() => Promise.reject(new Error("denied"))) }, configurable: true });
    const view = render(<Report id="r-1" client={api} hello={HELLO} />);
    await settle();
    click(view.all<HTMLButtonElement>(".report__actions button").find((one) => one.textContent === "Copy command")!);
    await settle();
    expect(view.get(".command__text").textContent).toBe("whizbang squint check reality-checks");
    expect(view.get(".command__said").textContent).toBe("Select the command and copy it: the page could not reach the clipboard.");
    expect(view.root.querySelector(".command__note")).toBeNull();
    view.unmount();
  });

  it("says why when the host has no report", async () => {
    const api = client();
    api.bytes = vi.fn(() => Promise.reject(new Error("the store holds no record of that run")));
    const view = render(<Report id="r-1" client={api} hello={HELLO} />);
    await settle();
    expect(view.get(".report__problem").textContent).toBe("Error: the store holds no record of that run");
    expect(view.root.querySelector("iframe")).toBeNull();
    view.unmount();
  });
});

describe("the report's words", () => {
  it("says the moment, the head's line, how it came out and a download's name", () => {
    expect(momentOf(new Date(2026, 0, 3, 9, 5).getTime())).toBe("3 Jan 2026, 09:05");
    expect(eyebrowOf({ ...RECORD, start_ms: null, cost: { lines: [], total: 0 } })).toBe("REPORT · RUN r-1 · free");
    expect(saidOf({ ...RECORD, verdict: null, outputs: [{ port: "image", type: "image", id: "x" }] })).toBe("Done. It made a picture.");
    expect(saidOf({ ...RECORD, verdict: null, outcome: "cancelled" })).toBe("Stopped before it ended. Nothing it made was kept.");
    expect(measuredOf({ name: "change_area", value: 12, unit: "px" })).toEqual({ name: "change area", value: "12 px" });
    expect(fileName("remove_prompt", "r-1", "html")).toBe("remove-prompt-r-1.html");
    expect(fileName(null, "r-1", "html")).toBe("run-r-1.html");
  });
});
