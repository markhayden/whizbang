// The replay of one run (plan mU, task B9a; frame D3.8): Replay… from a result's ⋯, offline
// with nothing spent, and live with its cost reviewed first; the report at the top of the
// replay's result: reproduced, or where it differs. Carried from ui/e2e/replay.spec.ts.
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { openForm } from "./form";
import { script } from "./models";
import { runOf } from "./run";
import { chainVia, pictureVia, runVia } from "./bundled";

test.afterEach(async ({ request, host }) => {
  await script(request, host, "reset");
});

/** A result's ⋯ › Replay…: its dialog. */
async function replayOf(page: Page, title: string) {
  await page.locator(".answer").getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Replay…" }).click();
  return page.getByRole("dialog", { name: `Replay ${title}` });
}

test("reproduced, and a changed one shows where it differs", async ({ page, request, host }) => {
  const image = await pictureVia(request, host, 81);
  const run = await runVia(request, host, "remove_prompt", { image, prompt: "the rake" });
  await openForm(page, host, `#/run/${run}`);
  const offline = await replayOf(page, "Remove what you name");
  await expect(offline).toContainText(`${run} · a new run, compared with this one`);
  await offline.getByRole("button", { name: "Replay offline" }).click();
  await expect(page).not.toHaveURL(new RegExp(`#/run/${run}$`));
  const report = page.getByRole("region", { name: "Replay report" });
  await expect(report.locator(".replay-report__title")).toHaveText("Reproduced");
  await expect(report).toContainText("offline · $0.00");
  await expect(report).toContainText(`A replay of ${run}`);
  // A check whose judge now answers otherwise, replayed live with its cost reviewed: the
  // report says where it differs.
  await script(request, host, "pass");
  const chain = await chainVia(request, host, 82, "the hose");
  await script(request, host, "fail");
  await page.goto(`${host.address}#/run/${chain.check}`);
  const live = await replayOf(page, "Check an edit");
  await live.getByRole("radio").nth(1).check();
  await expect(live.getByRole("group", { name: "Live, with the cost reviewed" })).toContainText("judge");
  await live.getByRole("button", { name: /^Replay live · up to \$/ }).click();
  await expect(page).not.toHaveURL(new RegExp(`#/run/${chain.check}$`));
  const differs = page.getByRole("region", { name: "Replay report" });
  await expect(differs.locator(".replay-report__title")).toHaveText(/^Differs in \d+ places?$/);
  await expect(differs).toContainText("live · $");
  expect(runOf(page)).not.toBe(chain.check);
});
