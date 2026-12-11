// Quit and the terminal's interrupt (plan mU, task B9b; frames D3b.3 and D3b.3b; O1 P14; ADR
// 0041, "Stopping"; SPEC.md section 7, "Quit and terminal shutdown cancel and account for
// running work and release the store"). Each case has a host of its own over a store that
// outlives it: the host is quit with a run going and its page open (its polls and pictures
// holding connections), then the store is read and opened again.
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import type { APIRequestContext, Page } from "@playwright/test";
import { BINARY, expect, startHost, stopHost, test, type Host } from "./fixtures";
import { give, openForm } from "./form";
import { script } from "./models";
import { api, runWhenReady, step } from "./run";
import { withKeptHost } from "./saved";

/** A removal started from the page and held at its segmenter, its page open: its run's id. */
async function going(page: Page, request: APIRequestContext, host: Host, seed: number): Promise<string> {
  await script(request, host, "hold");
  await openForm(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", `quit-${seed}.png`, seed);
  await page.locator("#field-prompt").fill("the hose");
  const run = await runWhenReady(page);
  await expect(step(page, "running").first()).toBeVisible();
  return run;
}

/**
 * Once the host has exited: the ledger holds no open reservation for the run, the store takes
 * a writer at once (another host opens over it), and the run's record says cancelled.
 */
async function accounted(request: APIRequestContext, store: string, pageDir: string, run: string): Promise<void> {
  const books = execFileSync(resolve(BINARY), ["cli", "spend", "status", "--store", store, "--run", run], { encoding: "utf8" });
  expect(books).toContain("reservation: released");
  expect(books).not.toMatch(/reservation: (open|interrupted|frozen)/);
  const asked = Date.now();
  const again = await startHost(store, pageDir);
  try {
    expect(Date.now() - asked, "a writer is taken at once").toBeLessThan(5_000);
    const record = await api<{ outcome: string; outputs: unknown[] }>(request, again.host, `/api/runs/${run}/record`);
    expect(record.outcome).toBe("cancelled");
    expect(record.outputs).toEqual([]);
  } finally {
    await stopHost(again.child);
  }
}

test("quit cancels the run, records cancelled, leaves no open reservation and frees the store", async ({ page, request, pageDir }) => {
  await withKeptHost(pageDir, async (kept) => {
    const run = await going(page, request, kept.host, 61);
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Quit whizbang…" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Quit whizbang?" });
    await expect(dialog).toContainText("One run is still going; quitting cancels it.");
    await expect(dialog).toContainText("ends as cancelled, kept in History");
    // It opens on the button that keeps playing.
    await expect(dialog.getByRole("button", { name: "Wait for it" })).toBeFocused();
    await dialog.getByRole("button", { name: "Cancel the run and quit" }).click();
    await expect(page.getByRole("heading", { name: "Stopped. You can close this tab." })).toBeVisible();
    await expect(page.locator("main")).toContainText("The store is free for the command line again.");
    await kept.host.exited;
    await accounted(request, kept.store, pageDir, run);
  });
});

test("a terminal interrupt does the same", async ({ page, request, pageDir }) => {
  await withKeptHost(pageDir, async (kept) => {
    const run = await going(page, request, kept.host, 62);
    kept.child.kill("SIGINT");
    await kept.host.exited;
    expect(kept.child.exitCode).toBe(0);
    await accounted(request, kept.store, pageDir, run);
  });
});
