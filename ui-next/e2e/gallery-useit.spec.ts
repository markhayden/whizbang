// The screenshot of Use it › In your app (plan mU, task B5b; frame 05b) at 1440, on a host
// of its own with a new store: a removal's calls, the MCP form shown, which names no run id
// or time. Compared on Ubuntu only, where its baseline is made (playwright.config.ts runs
// gallery*.spec.ts on Linux alone). What moves from one run to the next is masked.
import { expect, test, withHost } from "./fixtures";
import { give, openForm } from "./form";
import { badge, runWhenReady } from "./run";
import { formText, inYourApp } from "./useit";

test("use it in your app at 1440: a removal's calls as MCP's messages", async ({ page, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openForm(page, host, "#/k/rascal/remove_prompt");
    await give(page, "image", "porch.png", 7, [640, 480]);
    await page.locator("#field-prompt").fill("the hose");
    await runWhenReady(page);
    await expect(badge(page)).toHaveText("DONE");
    await expect(page.locator(".viewer__img").first()).toBeVisible();
    await inYourApp(page);
    await formText(page, "MCP");
    await page.evaluate(async () => {
      (document.activeElement as HTMLElement | null)?.blur();
      await document.fonts.ready;
    });
    await page.addStyleTag({ content: ".run-head__facts, .answer__facts, .callout__facts { display: inline-block; width: 220px; overflow: hidden; white-space: nowrap; }" });
    const moving = [".run-head__facts", ".answer__facts", ".callout__facts", ".run-side__caption--row > span:last-child", ".run-steps__figures", ".run-side__line:has(dt:text-is('Took')) dd"];
    await expect.soft(page).toHaveScreenshot("useit-05b-1440.png", { animations: "disabled", caret: "hide", scale: "css", mask: moving.map((selector) => page.locator(selector)) });
  });
});
