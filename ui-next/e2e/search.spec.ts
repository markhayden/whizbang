// Search in Chrome (plan mU, task B6; frame D6.1): a picture picked in search opens Home with
// it, and a task picked there opens with the picture given. Search's half of the old case
// ui/e2e/inputs.spec.ts "a picture picked in search starts a task, …", which the run page's
// task (B3) retires with the rest of it, since the old case runs to DONE.
import { expect, test } from "./fixtures";
import { file } from "./png";

// A name no other case of the worker's host gives a picture (inputs.spec.ts gives picked.png).

const READY = /(?<!not )ready/;

test("a picture picked in search opens a task with it", async ({ page, host }) => {
  await page.goto(host.opening);
  await expect(page.getByRole("status")).toContainText(READY);
  await page.locator(".home__import input[type=file]").setInputFiles(file("searched.png", 71));
  await expect(page.locator(".home__tile", { hasText: "searched.png" })).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByLabel("Search tools, tasks, examples and pictures").fill("searched.png");
  await page.getByRole("option", { name: /searched\.png/ }).click();
  await expect(page).toHaveURL(/#\/\?picture=sha256:[0-9a-f]{64}$/);
  const picked = new URL(page.url()).hash.split("=")[1]!;
  const panel = page.getByRole("region", { name: "Start a task with searched.png" });
  await panel.getByRole("button", { name: /Protect a first edit/ }).click();
  await expect(page).toHaveURL(/#\/k\/rascal\/protect$/);
  // The task's draft holds the picture in its field, for its form to show.
  const drafts = await page.evaluate(() => window.localStorage.getItem("whizbang.drafts") ?? "");
  const draft = (JSON.parse(drafts) as Array<{ task: string; values: Record<string, unknown>; pictures: Record<string, { name: string }> }>).find((one) => one.task === "protect");
  expect(Object.values(draft?.values ?? {})).toContain(picked);
  expect(draft?.pictures[picked]?.name).toBe("searched.png");
});
