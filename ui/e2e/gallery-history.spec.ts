// The screenshots of History and of a report of each kit (plan mU, task B7; frames D3.3 and
// D3.4) at 1440, on a host of its own with a new store. Compared on Ubuntu only, where their
// baselines are made (playwright.config.ts runs gallery*.spec.ts on Linux alone). What moves
// from one run to the next (times, ids, when) is masked, in the page and in the report's frame.
import type { Page } from "@playwright/test";
import { expect, test, withHost } from "./fixtures";
import { check, openAt, openReport, removal } from "./kept";
import { script } from "./models";
import { ran, stored } from "./results";

async function still(page: Page) {
  await page.evaluate(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => (image.complete ? undefined : new Promise((done) => image.addEventListener("load", done, { once: true })))));
  });
  const frame = page.frameLocator("iframe.isolated-frame");
  const moving = [page.locator(".status-bar"), page.locator(".run-row__time"), page.locator(".run-row__when"), page.locator(".report__eyebrow"), frame.locator(".meta"), frame.locator("td.mono"), frame.locator(".turn")];
  return { animations: "disabled" as const, caret: "hide" as const, scale: "css" as const, mask: moving };
}

test("History and a report of each kit at 1440", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const removed = await removal(request, host, "porch.png", 61);
    await script(request, host, "fail,placed");
    const checked = await check(request, host, "attic.png", 62);
    await script(request, host, "reset");
    const image = await stored(request, host, "kitchen.png", 63);
    await ran(request, host, "segment", { image, query: "the cup" });
    await openAt(page, host, "#/history");
    await expect(page.locator(".history__list [data-run]")).toHaveCount(3);
    await expect(page.locator(".history__foot")).toContainText("3 shown");
    await expect.soft(page).toHaveScreenshot("history-1440.png", await still(page));
    await openReport(page, host, removed);
    await expect(page.locator(".report .badge")).toHaveText("DONE");
    await expect.soft(page).toHaveScreenshot("report-rascal-1440.png", await still(page));
    await openReport(page, host, checked);
    await expect(page.locator(".report .badge")).toHaveText("FAILED");
    await expect.soft(page).toHaveScreenshot("report-squint-1440.png", await still(page));
  });
});
