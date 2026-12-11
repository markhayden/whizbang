// Continue (plan mU, task B3, item 3; task B0c's resume; frame 03b): a run that stopped where
// it was asked to, or failed at a step after its first, offers Continue, whose draft says the
// steps it keeps and those that run; run, it runs only those, and its result names the run it
// continued.
import { expect, test } from "./fixtures";
import { give, openForm } from "./form";
import { script } from "./models";
import { api, badge, runWhenReady, step, type Recorded } from "./run";

test.afterEach(async ({ request, host }) => {
  await script(request, host, "reset");
});

test("a run stopped at fill continues from fill and runs only the rest", async ({ page, request, host }) => {
  await openForm(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", "stopped.png", 110);
  await page.locator("#field-prompt").fill("the hose");
  await page.locator("#field-stop").check();
  const first = await runWhenReady(page);
  await expect(badge(page)).toHaveText("DONE · STOPPED AT FEATHER");
  await expect(page.locator(".answer__said")).toContainText("fill hasn't run");
  await page.getByRole("button", { name: "Continue from fill" }).click();
  // The draft says what it keeps and what runs.
  await expect(page).toHaveURL(/#\/k\/rascal\/remove_prompt$/);
  await expect(page.locator(".task-form__kept")).toContainText(`Continues ${first}: keeps segment, select, grow, close, plug, subtract, feather; runs fill.`);
  await expect(page.locator("#field-prompt")).toHaveValue("the hose");
  const second = await runWhenReady(page);
  await expect(badge(page)).toHaveText("DONE");
  // Only the fill ran.
  await expect(page.locator(".run-steps [data-state]")).toHaveCount(1);
  await expect(step(page, "done", "fill")).toBeVisible();
  await expect(page.locator(".run-side")).toContainText(`Continues ${first} from feather`);
  const record = await api<Recorded>(request, host, `/api/runs/${second}/record`);
  expect(record.continued).toMatchObject({ run: first, step: "feather", case: "stopped" });
  expect(record.outputs.some((output) => output.type === "image")).toBe(true);
});

test("a run failed at fill continues and its result names what it continued", async ({ page, request, host }) => {
  await script(request, host, "fail-at-fill");
  await openForm(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", "failed.png", 111);
  await page.locator("#field-prompt").fill("the hose");
  const first = await runWhenReady(page);
  const callout = page.locator(".run-main .callout");
  await expect(callout.locator(".badge")).toHaveText("ERROR");
  await expect(callout.locator(".callout__said")).toHaveText("It stopped at fill: that step ended as an error.");
  await expect(step(page, "failed", "fill")).toBeVisible();
  await script(request, host, "reset");
  await callout.getByRole("button", { name: "Continue from fill" }).click();
  await expect(page.locator(".task-form__kept")).toContainText(`Continues ${first}:`);
  const second = await runWhenReady(page);
  await expect(badge(page)).toHaveText("DONE");
  await expect(page.locator(".run-side")).toContainText(`Continues ${first} from fill`);
  const record = await api<Recorded>(request, host, `/api/runs/${second}/record`);
  expect(record.continued).toMatchObject({ run: first, step: "fill", case: "failed" });
});
