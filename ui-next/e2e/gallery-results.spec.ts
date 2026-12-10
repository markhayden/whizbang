// The screenshots of a result of each family B4a builds (plan mU, task B4a; frames D1.3,
// D1.2, D1.1, D1.4 and D1.5) at 1440, on a host of its own with a new store: a place drawn,
// a mask made (select), a mask shaped (grow), things found (segment) and a picture painted
// (fill), each from the artifacts the fixture host made. Compared on Ubuntu only, where their
// baselines are made (playwright.config.ts runs gallery*.spec.ts on Linux alone). What moves
// from one run to the next (times, when) is masked.
import type { Page } from "@playwright/test";
import { expect, test, withHost } from "./fixtures";
import { openRun, ran, stored } from "./results";

async function still(page: Page) {
  await expect(page.locator(".viewer__img").first()).toBeVisible();
  await expect(page.locator(".viewer__nothing")).toHaveCount(0);
  await page.evaluate(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => (image.complete ? undefined : new Promise((done) => image.addEventListener("load", done, { once: true })))));
  });
  await page.addStyleTag({ content: ".answer__facts { display: inline-block; width: 220px; overflow: hidden; white-space: nowrap; }" });
  const moving = [".answer__facts", ".run-side__caption--row > span:last-child", ".run-side__line:has(dt:text-is('Took')) dd"];
  return { animations: "disabled" as const, caret: "hide" as const, scale: "css" as const, mask: moving.map((selector) => page.locator(selector)) };
}

test("a result of each family at 1440: a place, a mask made, a mask shaped, things found, a picture painted", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const image = await stored(request, host, "courtyard.png", 7, [640, 480]);
    const found = await ran(request, host, "segment", { image, query: "the cup" });
    const masks = found.outputs.filter((one) => one.type === "mask").map((one) => one.id);
    const shots: Array<[string, string, Record<string, unknown>, string]> = [
      ["places", "rect", { image, box: "200 150 360 300" }, ".viewer__place"],
      ["making", "select", { mask: masks }, ".viewer__veil"],
      ["shaping", "grow", { mask: masks[0], px: 12, down_px: 24 }, '[data-layer="added"]'],
      ["painting", "fill", { image, mask: masks[0] }, ".viewer__swipe"],
    ];
    for (const [family, action, args, drawn] of [["finding", "segment", {}, ".viewer__chip"] as const, ...shots]) {
      const run = action === "segment" ? found : await ran(request, host, action, args);
      expect(run.outcome, action).toBe("completed");
      await openRun(page, host, run.run);
      await expect(page.locator(drawn).first()).toBeVisible();
      await expect.soft(page).toHaveScreenshot(`results-${family}-1440.png`, await still(page));
    }
  });
});
