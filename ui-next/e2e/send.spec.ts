// Use it › In whizbang and Run again (plan mU, task B3, item 5; frames 05a and D6.2; O1-17,
// O1-81): a result handed to another task, or to its own again, as a new draft that changes
// nothing of the run it came from. Every assertion of ui/e2e/send.spec.ts's five cases of
// sending (retired in scripts/e2e-retired/b3.tsv, whose header names where the new design
// differs).
import type { Page } from "@playwright/test";
import { expect, test, type Host } from "./fixtures";
import { give, openForm } from "./form";
import { script } from "./models";
import { api, badge, runOf, runWhenReady, type Recorded } from "./run";

test.afterEach(async ({ request, host }) => {
  await script(request, host, "reset");
});

/** A removal of `words` from a new picture, run to its end: its run. */
async function removed(page: Page, host: Host, task: string, seed: number, words: string): Promise<string> {
  await openForm(page, host, `#/k/rascal/${task}`);
  await give(page, "image", `send-${seed}.png`, seed);
  await page.locator("#field-prompt").fill(words);
  const run = await runWhenReady(page);
  await expect(badge(page)).toHaveText(/^(DONE|HELD|FAILED|NOT SURE)$/);
  return run;
}

/** Use it › In whizbang, then the task of this title. */
async function sendTo(page: Page, title: string): Promise<void> {
  await page.locator(".answer").getByRole("button", { name: /^Use it/ }).click();
  await page.getByRole("dialog", { name: "Use it" }).locator(".use-it__row", { has: page.locator(".use-it__title", { hasText: new RegExp(`^${title}$`) }) }).click();
}

test("run again opens a draft that does not touch the result", async ({ page, request, host }) => {
  const run = await removed(page, host, "remove_prompt", 43, "the bucket");
  const before = await api<Recorded>(request, host, `/api/runs/${run}/record`);
  await page.getByRole("region", { name: "Plan" }).getByRole("button", { name: /^Run again/ }).click();
  await expect(page).toHaveURL(/#\/k\/rascal\/remove_prompt$/);
  // The draft is the run's: its picture and its words.
  await expect(page.locator("#field-prompt")).toHaveValue("the bucket");
  await expect(page.locator(".task-field[data-field=image] .task-picture__name")).toContainText("its picture");
  // Changed and run, it makes a run of its own, with the new words and the same picture.
  await page.locator("#field-prompt").fill("the ladder");
  const again = await runWhenReady(page);
  await expect(badge(page)).toHaveText("DONE");
  const made = await api<Recorded>(request, host, `/api/runs/${again}/record`);
  expect(again).not.toBe(run);
  expect(made.arguments.find((argument) => argument.name === "prompt")?.value).toBe("the ladder");
  expect(made.inputs).toEqual(before.inputs);
  // The run it came from is as it was, in the store and on its page.
  expect(await api<Recorded>(request, host, `/api/runs/${run}/record`)).toEqual(before);
  await page.goto(`${host.address}#/run/${run}`);
  await expect(page.locator(".run-inputs__list")).toContainText("the bucket");
  await expect(page.locator(".run-inputs__list")).not.toContainText("the ladder");
});

test("send to check opens it with the source, the edit and the words", async ({ page, request, host }) => {
  const run = await removed(page, host, "remove_prompt", 41, "the hose");
  const record = await api<Recorded>(request, host, `/api/runs/${run}/record`);
  // Suggested first: the check of this edit, ready.
  await page.locator(".answer").getByRole("button", { name: /^Use it/ }).click();
  const first = page.getByRole("dialog", { name: "Use it" }).locator(".use-it__row").first();
  await expect(first.locator(".use-it__title")).toHaveText("Check an edit");
  await expect(first).toContainText("ready");
  await first.click();
  await expect(page).toHaveURL(/#\/k\/squint\/source-fidelity$/);
  await expect(page.locator(".sent-from")).toContainText("From Remove what you name");
  for (const field of [".task-field[data-field=source]", ".task-field[data-field=candidate]", ".task-field:has(#field-brief)"]) {
    await expect(page.locator(`${field} .pick-from`).first(), field).toHaveText("from the run");
  }
  await expect(page.locator("#field-brief")).toHaveValue(/the hose/);
  // The source is the removal's picture and the candidate its result.
  expect(record.outputs.find((output) => output.port === "image")!.id).toMatch(/^sha256:/);
  await expect(page.locator(".task-field[data-field=candidate] .task-picture__name")).toContainText("result");
  await expect(page.locator(".task-field[data-field=source] .task-picture__name")).toContainText("its picture");
});

test("back to the run returns to the sender", async ({ page, host }) => {
  const run = await removed(page, host, "remove_prompt", 42, "the cup");
  await sendTo(page, "Check an edit");
  await expect(page.locator(".sent-from")).toBeVisible();
  await page.locator(".sent-from").getByRole("button", { name: /Back to the run/ }).click();
  await expect(page).toHaveURL(new RegExp(`#/run/${run}$`));
  await expect(badge(page)).toHaveText("DONE");
  await expect(page.getByRole("group", { name: "View" }).getByRole("button", { name: "After" })).toBeVisible();
});

test("a result's mask sent to another rascal task binds as its mask with the sender's identity", async ({ page, request, host }) => {
  const run = await removed(page, host, "remove_prompt", 44, "the rake");
  const mask = (await api<Recorded>(request, host, `/api/runs/${run}/record`)).outputs.find((output) => output.type === "mask")!.id;
  await sendTo(page, "Protect a first edit");
  await expect(page).toHaveURL(/#\/k\/rascal\/protect$/);
  const field = page.locator(".task-field[data-field=mask]");
  await expect(field.locator(".pick-from")).toHaveText("from the run");
  await expect(field.locator('[aria-selected="true"]')).toHaveCount(1);
  const made = await runWhenReady(page);
  await expect(badge(page)).toHaveText("DONE");
  expect((await api<Recorded>(request, host, `/api/runs/${made}/record`)).inputs.find((input) => input.port === "mask")?.id).toBe(mask);
});

test("a removal sent to check carries the loop's job", async ({ page, request, host }) => {
  const run = await removed(page, host, "remove_checked", 45, "the garden hose");
  await sendTo(page, "Check an edit");
  await expect(page.locator(".sent-from")).toBeVisible();
  const checked = await runWhenReady(page);
  await expect(badge(page)).toHaveText(/^(HELD|FAILED|NOT SURE)$/);
  const record = await api<Recorded>(request, host, `/api/runs/${checked}/record`);
  const job = JSON.parse(String(record.arguments.find((argument) => argument.name === "job")?.value)) as { requirements: Array<{ id: string; text: string }>; brief: string };
  // The loop's own job: its three requirements, the phrase in the first.
  expect(job.requirements.map((requirement) => requirement.id)).toEqual(["RQ1", "RQ2", "RQ3"]);
  expect(job.requirements[0]!.text).toContain("the garden hose");
  expect(job.brief).toContain("the garden hose");
  expect(run).not.toBe(runOf(page));
});
