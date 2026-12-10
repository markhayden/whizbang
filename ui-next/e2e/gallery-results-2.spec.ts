// The screenshots of a result of each family B4b builds (plan mU, task B4b; frames 07b, D1.6,
// D1.7, D1.8, D2.2, 06 and D2.4) at 1440, on a host of its own with a new store: a measure's
// chart, change_map's map, profile's band, a cut's strips on its panorama, a check with its
// place, and Remove and check's attempts, each from the artifacts the fixture host made.
// Compared on Ubuntu only, where their baselines are made. What moves from one run to the
// next (times, when) is masked, as gallery-results.spec.ts masks it.
import type { Page } from "@playwright/test";
import { expect, test, withHost } from "./fixtures";
import { script } from "./models";
import { openRun, ran, stored, viewButton } from "./results";

async function still(page: Page, drawn: string) {
  await expect(page.locator(drawn).first()).toBeVisible();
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

test("a result of each B4b family at 1440: a measure, a map, a band, a cut, a check, the loop's attempts", async ({ page, request, pageDir }) => {
  test.setTimeout(60_000);
  await withHost(pageDir, [], async (host) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const panorama = await stored(request, host, "courtyard-360.png", 9, [512, 256], "equirectangular");
    const cut = await ran(request, host, "cut", { image: panorama, strip: 0.25 });
    const canvas = cut.outputs.find((one) => one.type === "image")!.id;
    const line = await ran(request, host, "line", { image: canvas, column: 128, width_px: 2 });
    const fan = await ran(request, host, "fan", { image: canvas, line: line.outputs[0]!.id });
    const profile = await ran(request, host, "profile", { band: fan.outputs.find((one) => one.type === "band_profile")!.id });
    const mask = profile.outputs.find((one) => one.type === "mask")!.id;
    const measure = await ran(request, host, "measure", { after: canvas, mask });
    const frame = await stored(request, host, "frame.png", 10, [640, 480]);
    const against = await stored(request, host, "against.png", 11, [640, 480]);
    const mapped = await ran(request, host, "change_map", { frame, against });
    const shots: Array<[string, string, string]> = [
      ["measure", measure.run, "svg.chart"],
      ["map", mapped.run, ".viewer__img"],
      ["band", profile.run, ".band-pane__band"],
      ["cut", cut.run, ".where-pane__box"],
    ];
    await script(request, host, "fail,placed");
    try {
      shots.push(["check", (await ran(request, host, "source-fidelity", { candidate: against, source: frame, brief: "Keep the fence." })).run, ".check-place"]);
      await script(request, host, "fail");
      shots.push(["loop", (await ran(request, host, "remove_checked", { image: frame, prompt: "the hose", attempts: 2 })).run, ".viewer__swipe"]);
    } finally {
      await script(request, host, "reset");
    }
    for (const [name, run, drawn] of shots) {
      await openRun(page, host, run);
      if (name === "loop") await expect(viewButton(page, "Attempts")).toBeVisible();
      await expect.soft(page).toHaveScreenshot(`results-${name}-1440.png`, await still(page, drawn));
    }
  });
});
