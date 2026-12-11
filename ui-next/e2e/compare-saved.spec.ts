// Compare two saved runs (plan mU, task B9b; frame D3.7; O1 P15; the acceptance row "Saved-run
// comparisons in the playground"): a baseline pinned from its run page, an attempt of the same
// task compared with it, their pictures side by side at one size, what differs marked and the
// same rows put back by Show all, and the pin kept through a reload.
import { expect, test } from "./fixtures";
import { more, removal } from "./saved";

test("a pinned baseline and an attempt side by side, the pin surviving a reload", async ({ page, host }) => {
  const baseline = await removal(page, host, "pinned.png", 36, "the hose");
  await more(page, "Pin as baseline");
  await expect(page.getByRole("status").filter({ hasText: "Pinned as the baseline" })).toBeVisible();
  // The attempt: the same task and picture, other words.
  const attempt = await removal(page, host, "pinned.png", 36, "the garden hose");
  await more(page, "Compare with baseline");
  await expect(page).toHaveURL(new RegExp(`#/compare/${baseline}/${attempt}$`));
  const shown = async () => {
    // The two pictures, named, drawn at one size.
    const figures = page.locator(".compare-stage__figure");
    await expect(figures).toHaveCount(2);
    await expect(figures.nth(0).locator("img")).toHaveAttribute("alt", "Baseline");
    await expect(figures.nth(1).locator("img")).toHaveAttribute("alt", "Attempt");
    const sizes = await figures.locator("img").evaluateAll((all) => all.map((one) => `${(one as HTMLImageElement).width}x${(one as HTMLImageElement).height}`));
    expect(sizes[0]).toBe(sizes[1]);
    // What was asked, side by side, the difference marked.
    const prompt = page.locator(".compare-differs__row", { has: page.locator(".compare-differs__name", { hasText: /^prompt$/ }) });
    await expect(prompt).toHaveAttribute("data-differs", "true");
    await expect(prompt).toContainText("the hose");
    await expect(prompt).toContainText("the garden hose");
    // Each run named in the left panel.
    await expect(page.locator(".compare-card__run").nth(0)).toContainText(baseline.slice(0, 6));
    await expect(page.locator(".compare-runs__label").first()).toContainText("BASELINE · PINNED");
  };
  await shown();
  // The picture they were both given is the same: hidden until Show all, then marked same.
  const inputs = page.getByRole("region", { name: "Inputs and outcome" });
  const image = inputs.locator(".compare-differs__row", { has: page.locator(".compare-differs__name", { hasText: /^image$/ }) });
  await page.getByRole("button", { name: "Show all" }).click();
  await expect(image.first()).toContainText("same");
  // Each whole run's cost, side by side.
  const cost = page.locator(".compare-differs__row", { has: page.locator(".compare-differs__name", { hasText: "cost, whole run" }) });
  await expect(cost.locator(".compare-differs__value").nth(0)).toHaveText(/^\$\d/);
  // The swipe and the difference draw the same two pictures.
  await page.getByRole("group", { name: "Compare" }).getByRole("button", { name: "Swipe" }).click();
  await expect(page.locator(".compare-stage__swipe img")).toHaveCount(2);
  await page.getByRole("group", { name: "Compare" }).getByRole("button", { name: "Difference" }).click();
  await expect(page.locator(".compare-stage__difference")).toBeVisible();
  // A reload keeps the pin, in the address and in the browser.
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`#/compare/${baseline}/${attempt}$`));
  await shown();
  expect(await page.evaluate(() => localStorage.getItem("whizbang.baseline"))).toContain(baseline);
});
