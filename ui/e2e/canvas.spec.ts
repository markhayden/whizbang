// The canvas at fit keeps a picture's own shape (finding O1-61): a tall picture (536 by
// 1920, what `cut` makes of a panorama) was once drawn as wide as the frame and as tall as
// the frame, about 3.4 times too wide. Each picture here is drawn the largest it can be
// inside the frame, with the width and height in the picture's own proportion.
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { give, openAt, picture, script } from "./play";

test.afterEach(async ({ request, host }) => {
  await script(request, host, "reset");
});

/**
 * What does not hold yet of the canvas at fit for a picture of this size: the picture
 * decoded, the box's shape within 1% of the picture's, the box inside the frame, and the
 * box as wide or as tall as the frame. Read in one look, in the page.
 */
function unmetAtFit(page: Page, width: number, height: number): Promise<string[]> {
  return page.locator(".canvas__frame--fit").evaluate(
    (frame, [width, height]) => {
      const inner = frame.querySelector(".canvas__inner");
      const img = frame.querySelector<HTMLImageElement>(".canvas__picture");
      if (!inner || !img) return ["a picture on the canvas"];
      const unmet: string[] = [];
      if (!img.complete || img.naturalWidth !== width || img.naturalHeight !== height) unmet.push(`decoded at ${width}×${height} (${img.naturalWidth}×${img.naturalHeight})`);
      const room = frame.getBoundingClientRect();
      const box = inner.getBoundingClientRect();
      const drawn = [img.getBoundingClientRect(), frame.querySelector(".canvas__marks")!.getBoundingClientRect()];
      if (box.width <= 0 || box.height <= 0) return [...unmet, "a box with a size"];
      const want = width / height;
      const got = box.width / box.height;
      if (Math.abs(got / want - 1) > 0.01) unmet.push(`the picture's shape (${box.width}×${box.height}, ${got.toFixed(4)} against ${want.toFixed(4)})`);
      for (const one of drawn) if (Math.abs(one.width - box.width) > 0.5 || Math.abs(one.height - box.height) > 0.5) unmet.push(`the picture and its marks the box's size (${one.width}×${one.height})`);
      if (box.left < room.left - 0.5 || box.right > room.right + 0.5 || box.top < room.top - 0.5 || box.bottom > room.bottom + 0.5) unmet.push("inside the frame");
      if (Math.abs(box.width - room.width) > 1 && Math.abs(box.height - room.height) > 1) unmet.push(`as wide or as tall as the frame (${box.width}×${box.height} in ${room.width}×${room.height})`);
      return unmet;
    },
    [width, height] as const,
  );
}

test("a tall picture and a wide one each keep their shape on the canvas at fit", async ({ page, host }) => {
  await openAt(page, host, "#/k/rascal/remove");
  for (const [seed, width, height] of [
    [80, 536, 1920],
    [81, 1920, 536],
  ] as const) {
    // The field that holds the tall picture is cleared before it takes the wide one.
    if (seed > 80) await page.locator(".field:has(#field-image)").getByRole("button", { name: "Clear" }).click();
    await give(page, "image", { name: `shape-${width}x${height}.png`, mimeType: "image/png", buffer: picture(seed, width, height) });
    await expect(page.locator(".canvas__fit")).toHaveText("fit");
    // Polled until the picture is decoded and laid out; the look says what does not hold.
    await expect.poll(() => unmetAtFit(page, width, height)).toEqual([]);
  }
});
