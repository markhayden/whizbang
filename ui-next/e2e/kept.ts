// What the cases of History, the report and Copy command share (plan mU, task B7; carried from
// ui/e2e/kept.ts): a fixture host over a store of the case's own that outlives it, so the host
// can be stopped and started again over the same runs; a removal and a check run through the
// API to their end; a page opened once the host has answered; and the report's frame.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { APIRequestContext, FrameLocator, Page } from "@playwright/test";
import { expect, startHost, stopHost, type Host } from "./fixtures";
import { ran, stored } from "./results";

export interface Kept {
  host: Host;
  /** Stops the host and starts another over the same store: its address and token are new. */
  restart(): Promise<Host>;
}

/** A host over a store of the case's own, stopped and the store removed when `use` is done. */
export async function withKeptHost<T>(pageDir: string, use: (kept: Kept) => Promise<T>): Promise<T> {
  const store = mkdtempSync(join(tmpdir(), "whizbang-e2e-kept-"));
  let started = await startHost(store, pageDir);
  const kept: Kept = {
    host: started.host,
    restart: async () => {
      await stopHost(started.child);
      started = await startHost(store, pageDir);
      kept.host = started.host;
      return started.host;
    },
  };
  try {
    return await use(kept);
  } finally {
    await stopHost(started.child);
    rmSync(store, { recursive: true, force: true });
  }
}

/** A rascal removal of these words from a new picture, run to its end: its run's id. */
export async function removal(request: APIRequestContext, host: Host, name: string, seed: number, words = "the hose"): Promise<string> {
  const image = await stored(request, host, name, seed);
  const ended = await ran(request, host, "remove_prompt", { image, prompt: words });
  expect(ended.outcome, name).toBe("completed");
  return ended.run;
}

/** Squint's check of a new picture (`reality-checks`, or another use case with its brief), run to its end: its run's id. */
export async function check(request: APIRequestContext, host: Host, name: string, seed: number, useCase = "reality-checks", brief?: string): Promise<string> {
  const candidate = await stored(request, host, name, seed);
  const ended = await ran(request, host, useCase, brief === undefined ? { candidate } : { candidate, brief });
  return ended.run;
}

/** A page of the playground, once the host has answered it. */
export async function openAt(page: Page, host: Host, route: string): Promise<void> {
  await page.goto(host.opening);
  await expect(page.getByRole("status")).toContainText(/(?<!not )ready/);
  await page.goto(`${host.address}${route}`);
}

/** The report of a run, opened in the page; the frame it is shown in. */
export async function openReport(page: Page, host: Host, run: string): Promise<FrameLocator> {
  await openAt(page, host, `#/run/${run}/report`);
  const frame = page.frameLocator("iframe.isolated-frame");
  await expect(frame.locator("h1")).toBeVisible();
  return frame;
}

/** Every picture of a frame is decoded: it has pixels. Their count. */
export async function picturesDecoded(frame: FrameLocator): Promise<number> {
  const images = frame.locator("img");
  const count = await images.count();
  for (let at = 0; at < count; at += 1) {
    await expect.poll(() => images.nth(at).evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  }
  return count;
}

/** What the report's frame shows, to compare before and after a restart. */
export async function evidence(frame: FrameLocator) {
  await expect(frame.locator("h2", { hasText: "Steps" }).or(frame.locator("h2", { hasText: "Cost" })).first()).toBeVisible();
  return {
    text: await frame.locator("body").innerText(),
    places: await frame.locator("svg rect").count(),
    pictures: await frame.locator("img").evaluateAll((all) => all.map((img) => (img as HTMLImageElement).src)),
  };
}
