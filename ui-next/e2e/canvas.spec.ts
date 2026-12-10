// The viewer at fit keeps a picture's own shape (plan mU, task B4a; frame 05a; findings
// O1-34 and O1-61): a tall picture (536 by 1920, what `cut` makes of a panorama) was once
// drawn as wide as the frame and as tall as the frame, about 3.4 times too wide. Each picture
// here, the picture a place was drawn on, is drawn the largest it can be inside the stage,
// with its width and height in the picture's own proportion, and its size stated.
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { openRun, ran, stored } from "./results";

/**
 * What does not hold yet of the viewer at fit for a picture of this size: the picture
 * decoded, the figure's shape within 1% of the picture's, the figure inside the stage, the
 * picture the figure's size and the place drawn on it at the picture's scale (its box from 10,
 * 10 to 100, 100 in the picture's pixels), and the figure as wide or as tall as the stage.
 * Read in one look, in the page.
 */
function unmetAtFit(page: Page, width: number, height: number): Promise<string[]> {
  return page.locator(".viewer__stage").evaluate(
    (stage, [width, height]) => {
      const figure = stage.querySelector(".viewer__figure");
      const img = stage.querySelector<HTMLImageElement>(".viewer__img");
      if (!figure || !img) return ["a picture on the stage"];
      const unmet: string[] = [];
      if (!img.complete || img.naturalWidth !== width || img.naturalHeight !== height) unmet.push(`decoded at ${width}×${height} (${img.naturalWidth}×${img.naturalHeight})`);
      const room = stage.getBoundingClientRect();
      const box = figure.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return [...unmet, "a figure with a size"];
      const want = width / height;
      const got = box.width / box.height;
      if (Math.abs(got / want - 1) > 0.01) unmet.push(`the picture's shape (${box.width}×${box.height}, ${got.toFixed(4)} against ${want.toFixed(4)})`);
      const drawn = img.getBoundingClientRect();
      if (Math.abs(drawn.width - box.width) > 0.5 || Math.abs(drawn.height - box.height) > 0.5) unmet.push(`the picture the figure's size (${drawn.width}×${drawn.height})`);
      const place = figure.querySelector(".viewer__place")?.getBoundingClientRect();
      const scale = box.width / width;
      if (!place) unmet.push("the place drawn");
      else if ([place.left - box.left - 10 * scale, place.top - box.top - 10 * scale, place.width - 90 * scale, place.height - 90 * scale].some((off) => Math.abs(off) > 1)) unmet.push(`the place at the picture's scale (${place.left - box.left},${place.top - box.top} ${place.width}×${place.height} at ${scale})`);
      if (box.left < room.left - 0.5 || box.right > room.right + 0.5 || box.top < room.top - 0.5 || box.bottom > room.bottom + 0.5) unmet.push("inside the stage");
      if (Math.abs(box.width - room.width) > 1 && Math.abs(box.height - room.height) > 1) unmet.push(`as wide or as tall as the stage (${box.width}×${box.height} in ${room.width}×${room.height})`);
      return unmet;
    },
    [width, height] as const,
  );
}

test("tall and wide pictures keep their shape at fit", async ({ page, request, host }) => {
  for (const [seed, width, height] of [
    [80, 536, 1920],
    [81, 1920, 536],
  ] as const) {
    const image = await stored(request, host, `shape-${width}x${height}.png`, seed, [width, height]);
    const placed = await ran(request, host, "rect", { image, box: "10 10 100 100" });
    await openRun(page, host, placed.run);
    // At fit, with the picture's size stated beside the zoom.
    await expect(page.locator(".zoom .zoom__button[aria-pressed=true]")).toHaveText("fit");
    await expect(page.locator(".zoom__size")).toContainText(`${width} × ${height} · `);
    // Polled until the picture is decoded and laid out; the look says what does not hold.
    await expect.poll(() => unmetAtFit(page, width, height)).toEqual([]);
  }
});
