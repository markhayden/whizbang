// Before and after (plan mU, task B4a; frame 05a; findings O1-45, O1-66, O1-85): a result's
// source and its picture in one view switcher, Swipe ▾ holding side by side, swipe and
// difference, every one at one zoom; and two pictures wider than half the stage both fit
// side by side.
import { expect, test } from "./fixtures";
import { figures, openRun, ran, stored, viewButton } from "./results";

/** Picks one way of comparing from Swipe ▾'s menu. */
async function compareBy(page: import("@playwright/test").Page, name: string) {
  await viewButton(page, /▾$/).click();
  await page.getByRole("menu", { name: "How to compare" }).getByRole("menuitemradio", { name }).click();
  await expect(viewButton(page, `${name} ▾`)).toHaveAttribute("aria-pressed", "true");
}

test("side by side, swipe and difference at one zoom", async ({ page, request, host }) => {
  const image = await stored(request, host, "compare.png", 31);
  const removed = await ran(request, host, "remove_prompt", { image, prompt: "the hose" });
  expect(removed.outcome).toBe("completed");
  await openRun(page, host, removed.run);
  await expect(page.locator(".run-main .answer .badge")).toHaveText("DONE");
  // It opens on Swipe, one row of views (O1-45, O1-85).
  await expect(viewButton(page, "Swipe ▾")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("group", { name: "View" })).toHaveCount(1);
  // Side by side: the two pictures, each at the same size, so one zoom for both.
  await compareBy(page, "Side by side");
  const side = page.locator(".viewer__side .viewer__figure");
  await expect(side).toHaveCount(2);
  await expect(side.nth(0).locator("img")).toHaveAttribute("alt", "Before");
  await expect(side.nth(1).locator("img")).toHaveAttribute("alt", "After");
  const sizes = await side.evaluateAll((all) => all.map((one) => `${(one as HTMLElement).style.width}|${(one as HTMLElement).style.height}`));
  expect(sizes[0]).toBe(sizes[1]);
  // Swipe: the result under the source, cut where the handle is, at the stage's full height.
  await compareBy(page, "Swipe");
  const swipe = page.locator(".viewer__swipe");
  await expect(swipe.locator("img")).toHaveCount(2);
  await swipe.getByRole("slider").fill("20");
  await expect(swipe.locator(".viewer__top")).toHaveAttribute("style", /inset\(0px 80% 0px 0px\)|inset\(0 80% 0 0\)/);
  const handle = await swipe.locator(".viewer__handle").boundingBox();
  const whole = await swipe.boundingBox();
  expect(handle?.height).toBe(whole?.height);
  // Difference: drawn from the two pictures, at the same size, and not blank (the fill
  // changed the picture).
  await compareBy(page, "Difference");
  const difference = page.locator(".viewer__difference");
  await expect(difference).toBeVisible();
  await expect
    .poll(() =>
      difference.evaluate((canvas) => {
        const drawn = (canvas as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, (canvas as HTMLCanvasElement).width, (canvas as HTMLCanvasElement).height).data;
        let lit = 0;
        for (let i = 0; i < drawn.length; i += 4) if (drawn[i]! + drawn[i + 1]! + drawn[i + 2]! > 0) lit += 1;
        return lit;
      }),
    )
    .toBeGreaterThan(0);
  const box = await difference.boundingBox();
  // At fit, the one picture alone is drawn larger than each of two side by side; at 1:1 all three ways draw it at its own size.
  expect(box!.width).toBeGreaterThanOrEqual(parseFloat(sizes[0]!.split("|")[0]!));
  await page.locator(".zoom").getByRole("button", { name: "1:1" }).click();
  await expect(page.locator(".zoom__size")).toHaveText("64 × 64 · 100%");
  await expect(figures(page)).toHaveAttribute("style", /width: 64px; height: 64px/);
  await compareBy(page, "Side by side");
  await expect(side.nth(0)).toHaveAttribute("style", /width: 64px; height: 64px/);
  await expect(side.nth(1)).toHaveAttribute("style", /width: 64px; height: 64px/);
  await compareBy(page, "Swipe");
  await expect(figures(page)).toHaveAttribute("style", /width: 64px; height: 64px/);
});

test("two wide pictures fit side by side at one zoom", async ({ page, request, host }) => {
  const image = await stored(request, host, "large.png", 32, [640, 480]);
  const removed = await ran(request, host, "remove_prompt", { image, prompt: "the hose" });
  await openRun(page, host, removed.run);
  await compareBy(page, "Side by side");
  // The zoom follows the stage as it is measured, so the stage and the two pictures are read
  // in one look, in the page, and looked at again until both pictures are decoded and laid
  // out at one zoom inside the stage. The look says which part does not hold yet, and a
  // failure names it. Polled, never timed.
  await expect
    .poll(() =>
      page.locator(".viewer__stage").evaluate((stage) => {
        const shown = [...stage.querySelectorAll(".viewer__side .viewer__figure")];
        const images = shown.map((figure) => figure.querySelector("img"));
        if (shown.length !== 2) return ["two pictures"];
        const room = stage.getBoundingClientRect();
        const [before, after] = shown.map((figure) => figure.getBoundingClientRect()) as [DOMRect, DOMRect];
        const unmet: string[] = [];
        if (!images.every((img) => img !== null && img.complete && img.naturalWidth > 0)) unmet.push("both decoded");
        if (before.width !== after.width) unmet.push(`one width (${before.width} and ${after.width})`);
        if (before.width <= 100) unmet.push(`wider than 100 (${before.width})`);
        if (after.right > room.right + 0.5) unmet.push(`inside the stage's width (${after.right} past ${room.right})`);
        if (before.bottom > room.bottom + 0.5) unmet.push(`inside the stage's height (${before.bottom} past ${room.bottom})`);
        return unmet;
      }),
    )
    .toEqual([]);
});
