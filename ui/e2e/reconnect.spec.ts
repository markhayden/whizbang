// Runs belong to the host, not to the page (plan mU, task B3, item 2; frame 02; plan m5,
// "Reconnecting"): a reloaded page follows the run it shows, and a run whose tab was closed
// goes on, found in Home's Continue by a new tab. Every assertion of ui/e2e/reconnect.spec.ts
// (retired in scripts/e2e-retired/b3.tsv).
import { expect, test } from "./fixtures";
import { give, openForm } from "./form";
import { script } from "./models";
import { badge, runOf, runWhenReady, step } from "./run";

test.afterEach(async ({ request, host }) => {
  await script(request, host, "reset");
});

test("a reloaded page follows the running run", async ({ page, request, host }) => {
  await script(request, host, "hold");
  await openForm(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", "reload.png", 30);
  await page.locator("#field-prompt").fill("the hose");
  await runWhenReady(page);
  await expect(step(page, "running")).toBeVisible();
  await page.reload();
  await expect(badge(page)).toHaveText(/^RUNNING/);
  await expect(step(page, "running")).toContainText("segment");
  await script(request, host, "release");
  await expect(badge(page)).toHaveText("DONE");
});

test("a run from a closed tab ends completed and a new tab finds it in Continue", async ({ page, request, host, context }) => {
  await script(request, host, "hold");
  await openForm(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", "closed.png", 31);
  await page.locator("#field-prompt").fill("the hose");
  await runWhenReady(page);
  const run = runOf(page);
  await expect(step(page, "running")).toBeVisible();
  await page.close();
  const again = await context.newPage();
  await again.goto(host.opening);
  const row = again.locator(".continue-row", { hasText: run });
  await expect(row).toContainText("RUNNING");
  await row.click();
  await expect(again).toHaveURL(new RegExp(`#/run/${run}`));
  await script(request, host, "release");
  await expect(badge(again)).toHaveText("DONE");
  await expect(again.getByRole("group", { name: "View" }).getByRole("button", { name: "After" })).toBeVisible();
  await again.close();
});
