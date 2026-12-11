// What the cases of saved runs, examples, tool pages and Quit share (plan mU, task B9b): a fixture
// host of a case's own over a store that outlives it, so the host can be quit, or stopped and
// started again over the same runs; and a removal run from the page to its end. Carried from
// ui/e2e/kept.ts and ui/e2e/quit.spec.ts.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expect, startHost, stopHost, type Host } from "./fixtures";
import { give, openForm } from "./form";
import { badge, runWhenReady } from "./run";

export interface Kept {
  host: Host;
  /** The host's process, to interrupt from the terminal. */
  child: import("node:child_process").ChildProcess;
  store: string;
  /** Stops the host, does `between` to the store's folder while no host holds it, and starts another over it. */
  restartAfter(between: (store: string) => void): Promise<Host>;
}

/** A host over a store of the case's own, stopped and the store removed when `use` is done. */
export async function withKeptHost<T>(pageDir: string, use: (kept: Kept) => Promise<T>): Promise<T> {
  const store = mkdtempSync(join(tmpdir(), "whizbang-e2e-kept-"));
  let started = await startHost(store, pageDir);
  const kept: Kept = {
    host: started.host,
    child: started.child,
    store,
    restartAfter: async (between) => {
      await stopHost(started.child);
      between(store);
      started = await startHost(store, pageDir);
      kept.host = started.host;
      kept.child = started.child;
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

/** A rascal removal run from the page to its end: its run's id. */
export async function removal(page: Page, host: Host, name: string, seed: number, words = "the hose"): Promise<string> {
  await openForm(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", name, seed);
  await page.locator("#field-prompt").fill(words);
  const run = await runWhenReady(page);
  await expect(badge(page)).toHaveText("DONE");
  return run;
}

/** The run page's More menu, opened, and one of its items. */
export async function more(page: Page, item: string | RegExp) {
  await page.getByRole("button", { name: "More ▾", exact: true }).click();
  await page.getByRole("menuitem", { name: item }).click();
}
