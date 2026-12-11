// The shell in Chrome (plan mU, task B1c): its columns at the three widths the plan names,
// and the top bar's spend meter from the host's books. The file runs against the gallery
// build (playwright.config.ts), whose sample of a page of three columns
// (`#/components/shell`) the columns are read on, since no page of the production build has
// side panels yet; the gallery build is the production one with the gallery added.
import { expect, test } from "./fixtures";

test("the shell at 1280, 1440 and 1920 keeps its columns", async ({ page, host }) => {
    const widths = async () =>
      page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
        return {
          left: box("aside[data-side=left]")?.width,
          main: box(".columns__main")?.width,
          right: box("aside[data-side=right]")?.width,
          bar: box(".top-bar")?.height,
          page: document.documentElement.scrollWidth,
        };
      });
    // 1440, the width the frames are drawn at: 380, 740 and 320.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(host.opening);
    await page.evaluate(() => {
      window.location.hash = "#/components/shell";
    });
    await expect(page.locator(".columns__main")).toBeVisible();
    expect(await widths()).toEqual({ left: 380, main: 740, right: 320, bar: 52, page: 1440 });
    // 1920: the panels keep their widths; the middle takes the rest.
    await page.setViewportSize({ width: 1920, height: 1080 });
    expect(await widths()).toEqual({ left: 380, main: 1220, right: 320, bar: 52, page: 1920 });
    // 1280, opened there: under 1360 the panels start as rails, and the middle keeps the rest.
    await page.evaluate(() => window.localStorage.clear());
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.reload();
    await expect(page.locator(".columns__main")).toBeVisible();
    expect(await widths()).toEqual({ left: 44, main: 1192, right: 44, bar: 52, page: 1280 });
    // A rail opens again; `]` shuts and opens the right panel from the keyboard.
    await page.getByRole("button", { name: "Remove at a place", exact: true }).click();
    expect((await widths()).left).toBe(380);
    await page.keyboard.press("]");
    expect((await widths()).right).toBe(320);
    expect((await widths()).main).toBe(1280 - 380 - 320);
    // Under 1280 the page keeps its 1280 and scrolls sideways.
    await page.setViewportSize({ width: 1100, height: 800 });
    expect((await widths()).page).toBe(1280);
});

test("the top bar says spent of the allowance from the host's books", async ({ page, host }) => {
  const books = page.waitForResponse((response) => response.url() === `${host.address}api/spend`);
  await page.goto(host.opening);
  const answer = (await (await books).json()) as { allowance: number; counted: { exactly: boolean; sum: { usd: number } } };
  const meter = page.locator(".spend");
  const counted = `$${answer.counted.sum.usd.toFixed(2)}`;
  await expect(meter).toHaveAttribute("aria-label", `${answer.counted.exactly ? counted : `at least ${counted}`} of $${answer.allowance}`);
  await expect(page.locator(".spend__of")).toHaveText(`of $${answer.allowance}`);
  // The fixture's store is given ten dollars; hovered, the meter says what is charged, held and unresolved.
  expect(answer.allowance).toBe(10);
  await meter.hover();
  await expect(page.getByRole("tooltip")).toContainText("Charged");
  await expect(page.getByRole("tooltip")).toContainText("Unresolved");
});
