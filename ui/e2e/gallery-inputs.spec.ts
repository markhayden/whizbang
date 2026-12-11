// The screenshots of picking inputs (plan mU, task B2b; frame D6.2) at 1440, on a host of its
// own with a new store: a list field beside the library over the canvas; a picture twice as
// wide as tall asked about; and a draft sent from a run, its first line and its tags. Compared
// on Ubuntu only, where their baselines are made (playwright.config.ts runs gallery*.spec.ts
// on Linux alone).
import type { Page } from "@playwright/test";
import { expect, test, withHost } from "./fixtures";
import { give, openForm, runButton } from "./form";
import { picture } from "./png";

async function still(page: Page) {
  await page.evaluate(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => (image.complete ? undefined : new Promise((done) => image.addEventListener("load", done, { once: true })))));
  });
  return { animations: "disabled" as const, caret: "hide" as const, scale: "css" as const };
}

test("picking inputs at 1440: a list and the library, a panorama asked about, a sent draft", async ({ page, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // A list of three in order, and the library open over the canvas for the edited picture.
    await openForm(page, host, "#/k/squint/reference-consistency");
    for (const [name, seed] of [
      ["hotel-pool-original.png", 11],
      ["hotel-pool-chairs.png", 12],
      ["hotel-pool-widened.png", 13],
    ] as const) {
      await give(page, "references", name, seed, [96, 64]);
    }
    await expect(page.locator(".pick-list__label")).toHaveCount(3);
    await page.locator(".task-field[data-field=candidate]").getByRole("button", { name: "pick from the library" }).click();
    const library = page.getByRole("region", { name: /^Pick the / });
    await expect(library.locator(".library-pick__tile img")).toHaveCount(3);
    await expect(library.locator(".library-pick__used")).toHaveCount(3);
    await expect.soft(page).toHaveScreenshot("inputs-list-library-1440.png", await still(page));
    // A picture twice as wide as tall: asked once, before it is sent.
    await page.goto(`${host.address}#/k/rascal/remove_prompt`);
    await page.locator("input[type=file]#field-image").setInputFiles({ name: "courtyard-360.png", mimeType: "image/png", buffer: picture(21, 256, 128) });
    await expect(page.getByRole("button", { name: "A 360° panorama" })).toBeVisible();
    await expect.soft(page).toHaveScreenshot("inputs-panorama-1440.png", await still(page));
    // A draft sent from a run: where it came from, and its fields tagged until changed.
    await page.goto(`${host.address}#/k/squint/source-fidelity`);
    await give(page, "candidate", "brick-house-edited.png", 31, [96, 64]);
    await give(page, "source", "brick-house-original.png", 32, [96, 64]);
    await page.locator("#field-brief").fill("Remove what was boxed: the lantern");
    // The draft holds what was given; the form is left, so nothing it saves later can
    // write over the draft's sent line, which is then put in as Send to would put it.
    await expect.poll(() => page.evaluate(() => window.localStorage.getItem("whizbang.drafts") ?? "")).toContain("the lantern");
    await page.goto(`${host.address}#/`);
    await page.evaluate(() => {
      const drafts = JSON.parse(window.localStorage.getItem("whizbang.drafts") ?? "[]") as Array<Record<string, unknown>>;
      const draft = drafts.find((one) => one.task === "source-fidelity")!;
      draft.sent = { run: "r-sent", kit: "rascal", title: "Remove at a place", at: Date.now() - 25 * 60_000, fields: ["candidate", "source", "brief"] };
      window.localStorage.setItem("whizbang.drafts", JSON.stringify(drafts));
    });
    await page.goto(`${host.address}#/k/squint/source-fidelity`);
    await expect(page.locator(".sent-from")).toContainText("From Remove at a place · 25m ago");
    await expect(page.locator(".pick-from")).toHaveCount(3);
    await expect(page.locator(".task-canvas img")).toBeVisible();
    await expect(runButton(page)).toBeEnabled();
    await expect.soft(page).toHaveScreenshot("inputs-sent-1440.png", await still(page));
  });
});
