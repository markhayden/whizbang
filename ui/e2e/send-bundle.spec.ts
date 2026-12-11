// Bundle this run (plan mU, task B9a; frames 05a and D3.6; O1-75): from a result's ⋯, its
// size said about before it is written and exactly once it is, one file that another
// playground reads for what it holds and then imports. Carried from ui/e2e/send.spec.ts,
// "bundle this run downloads one file that imports into another playground".
import { readFileSync } from "node:fs";
import { expect, test, withHost } from "./fixtures";
import { openForm } from "./form";
import { pictureVia, runVia } from "./bundled";

test("bundle this run imports into another playground", async ({ page, request, host, pageDir }) => {
  const image = await pictureVia(request, host, 46);
  const run = await runVia(request, host, "remove_prompt", { image, prompt: "the hammock" });
  await openForm(page, host, `#/run/${run}`);
  await page.locator(".answer").getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Bundle this run…" }).click();
  const dialog = page.getByRole("dialog", { name: `Bundle run ${run}` });
  // Before it is written: about the sum of what the store holds of the run.
  await expect(dialog.locator(".bundle-dialog__line")).toHaveText(/^about [\d.]+ (B|KB|MB) · \d+ runs? · 1 picture given · \d+ outputs?$/);
  await expect(dialog).toContainText("no keys, tokens or endpoints");
  const downloading = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download bundle" }).click();
  const download = await downloading;
  const bytes = readFileSync(await download.path());
  expect(download.suggestedFilename()).toBe(`${run}.whizbang-bundle`);
  // Once written: the file's exact size, and no estimate.
  await expect(dialog.locator(".bundle-dialog__line")).toHaveText(new RegExp(`^Written: ${run}\\.whizbang-bundle, [\\d.]+ (B|KB|MB)\\.`));
  const exact = (await dialog.locator(".bundle-dialog__line").textContent()) ?? "";
  const [, size, unit] = /, ([\d.]+) (B|KB|MB)\./.exec(exact)!;
  const scale = { B: 1, KB: 1000, MB: 1_000_000 }[unit as "B" | "KB" | "MB"];
  expect(Math.abs(Number(size) * scale - bytes.length)).toBeLessThan(scale / 10 + 1);
  await withHost(pageDir, [], async (other) => {
    await openForm(page, other, "#/bundles");
    await expect(page.locator(".bundles-list__none")).toContainText("No bundle yet");
    await page.locator(".drop input[type=file]").setInputFiles({ name: download.suggestedFilename(), mimeType: "application/octet-stream", buffer: bytes });
    const preview = page.locator(".bundles-card--preview");
    await expect(preview).toContainText("1 · remove_prompt");
    await preview.getByRole("button", { name: "Import" }).click();
    await expect(page).toHaveURL(/#\/bundles\/sha256:[0-9a-f]{64}$/);
    const card = page.locator(".bundles-card--shown");
    await expect(card).toContainText("Remove what you name");
    await expect(card).toContainText("step 1 replays offline");
    await expect(page.locator(".bundles-list__row")).toHaveCount(1);
  });
});
