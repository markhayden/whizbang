// The screenshots of the run page (plan mU, task B3; frames 02, 03, 03b and 04) at 1440, on a
// host of its own with a new store: running while the mask is made, running while it is
// painted out, stopped before a fill it may not send, and done. Compared on Ubuntu only,
// where their baselines are made (playwright.config.ts runs gallery*.spec.ts on Linux alone).
// What moves from one run to the next (times, ids, when) is masked.
import type { Page } from "@playwright/test";
import { expect, test, withHost } from "./fixtures";
import { give, openForm } from "./form";
import { script } from "./models";
import { badge, runWhenReady, step } from "./run";

async function still(page: Page) {
  await page.evaluate(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => (image.complete ? undefined : new Promise((done) => image.addEventListener("load", done, { once: true })))));
  });
  // What moves is masked at one width, so a longer time does not move the mask's edge.
  await page.addStyleTag({ content: ".run-head__facts, .answer__facts, .callout__facts { display: inline-block; width: 220px; overflow: hidden; white-space: nowrap; }" });
  const moving = [".run-head__facts", ".answer__facts", ".callout__facts", ".run-side__caption--row > span:last-child", ".run-steps__figures", ".run-side__line:has(dt:text-is('Took')) dd"];
  return { animations: "disabled" as const, caret: "hide" as const, scale: "css" as const, mask: moving.map((selector) => page.locator(selector)) };
}

test("the run page at 1440: making the mask, painting it out, stopped before sending, done", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // 02: held while the mask is made.
    await script(request, host, "hold");
    await openForm(page, host, "#/k/rascal/remove_prompt");
    await give(page, "image", "porch.png", 7, [640, 480]);
    await page.locator("#field-prompt").fill("the hose");
    await runWhenReady(page);
    await expect(step(page, "running", "segment")).toBeVisible();
    await expect(page.locator(".viewer__img").first()).toBeVisible();
    await expect.soft(page).toHaveScreenshot("run-02-1440.png", await still(page));
    // 03: held at the fill, which holds its cost.
    await script(request, host, "release,hold-fill");
    await expect(step(page, "running", "fill")).toBeVisible();
    await expect(page.locator(".run-side")).toContainText("$0.04");
    await expect(page.locator(".viewer__img").first()).toBeVisible();
    await expect.soft(page).toHaveScreenshot("run-03-1440.png", await still(page));
    await script(request, host, "release");
    // 04: done.
    await expect(badge(page)).toHaveText("DONE");
    await expect(page.locator(".viewer__img").first()).toBeVisible();
    await expect.soft(page).toHaveScreenshot("run-04-1440.png", await still(page));
    // 03b: stopped before a fill whose recipient is not approved.
    await openForm(page, host, "#/k/rascal/remove_prompt");
    await give(page, "image", "porch.png", 7, [640, 480]);
    await page.locator("#field-prompt").fill("the hose");
    await page.locator("#field-filler").click();
    await page.getByRole("radiogroup", { name: "Filler" }).locator("label", { hasText: "remote-fill" }).click();
    await page.locator("#field-stop").check();
    await runWhenReady(page);
    await expect(page.locator(".run-main .callout .badge")).toHaveText("STOPPED BEFORE SENDING");
    await expect(page.locator(".viewer__img").first()).toBeVisible();
    await expect.soft(page).toHaveScreenshot("run-03b-1440.png", await still(page));
  });
});
