// The screenshots of saved runs, examples, a tool's page and Quit (plan mU, task B9b; frames D3.7,
// D3b.1, D3b.2, D3b.3 and D3b.3b) at 1440, on a host of its own with a new store, so nothing
// another case did is in them. Compared on Ubuntu only, where their baselines are made
// (playwright.config.ts runs gallery*.spec.ts on Linux alone). What moves from one run to the
// next (times, ids, when) is masked.
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test, withHost, type Host } from "./fixtures";
import { call, script } from "./models";
import { ran, stored } from "./results";

/** A run whose fill the fixture holds for `ms` before letting it go: a run that takes at least that long. */
async function held(request: APIRequestContext, host: Host, action: string, args: Record<string, unknown>, ms: number) {
  await script(request, host, "hold-fill");
  const going = ran(request, host, action, args);
  await new Promise((done) => setTimeout(done, ms));
  await script(request, host, "release");
  return going;
}

async function still(page: Page, moving: string[] = []) {
  await page.evaluate(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => (image.complete ? undefined : new Promise((done) => image.addEventListener("load", done, { once: true })))));
  });
  return { animations: "disabled" as const, caret: "hide" as const, scale: "css" as const, mask: [".status-bar", ...moving].map((selector) => page.locator(selector)) };
}

test("Compare, Saved examples, a tool's page and Quit at 1440", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const image = await stored(request, host, "porch.png", 7, [640, 480]);
    const baseline = await ran(request, host, "remove_prompt", { image, prompt: "the hose" });
    // The attempt's fill is held two seconds, so the two runs' times always differ and the
    // masked time row is always there: on real timing alone it came and went.
    const attempt = await held(request, host, "remove_prompt", { image, prompt: "the garden hose" }, 2000);

    // D3.7: the two runs side by side, what differs on the right.
    await page.goto(host.opening);
    await expect(page.getByRole("status")).toContainText(/(?<!not )ready/);
    await page.goto(`${host.address}#/compare/${baseline.run}/${attempt.run}`);
    await expect(page.locator(".compare-stage__figure img")).toHaveCount(2);
    await expect(page.locator(".compare-card__thumb img")).toHaveCount(2);
    await expect.soft(page).toHaveScreenshot("compare-1440.png", await still(page, [".compare-card__facts", ".compare-card__run", ".compare-stage__tag", ".compare-differs__row:has(.compare-differs__name:text-is('time'))"]));

    // D3b.1: two examples saved, listed with their pictures.
    for (const [run, name] of [
      [baseline.run, "Porch hose"],
      [attempt.run, "Porch hose, wider"],
    ] as const) {
      const saved = await call(request, host, "POST", "api/examples", { run, name, notes: "" });
      expect(saved.status(), name).toBe(201);
    }
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.goto(`${host.address}#/examples`);
    await expect(page.locator(".examples-main .example__picture[src]")).toHaveCount(2);
    await expect.soft(page).toHaveScreenshot("examples-1440.png", await still(page));

    // D3b.2: a tool's page, its examples' pictures decoded.
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.goto(`${host.address}#/record/change_map`);
    await expect(page.locator(".tool-page__picture img")).toHaveCount(8);
    await expect.soft(page).toHaveScreenshot("tool-page-1440.png", await still(page));

    // D3b.3: Quit with a run going, over Home.
    await page.setViewportSize({ width: 1440, height: 940 });
    await script(request, host, "hold");
    const prepared = (await (await call(request, host, "POST", "api/prepare", { action: "remove_prompt", arguments: { image, prompt: "the hose" } })).json()) as { handle: string };
    expect((await call(request, host, "POST", "api/runs", { action: "remove_prompt", arguments: { image, prompt: "the hose" }, handle: prepared.handle, request_id: `e2e-quit-${Date.now()}` })).status()).toBe(201);
    await page.goto(`${host.address}#/`);
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Quit whizbang…" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Quit whizbang?" });
    await expect(dialog).toContainText("One run is still going");
    await expect(dialog.locator(".quit-dialog__thumb img")).toBeVisible();
    await expect.soft(page).toHaveScreenshot("quit-1440.png", await still(page, [".quit-dialog__run-facts", ".home__continue .continue-row"]));

    // D3b.3b: after quitting.
    await dialog.getByRole("button", { name: "Cancel the run and quit" }).click();
    await expect(page.getByRole("heading", { name: "Stopped. You can close this tab." })).toBeVisible();
    await expect.soft(page).toHaveScreenshot("quit-after-1440.png", await still(page));
    await host.exited;
  });
});
