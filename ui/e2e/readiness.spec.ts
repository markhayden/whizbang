// Readiness per choice and a paid run's bound, before Run, on the task form (plan mU, task
// B2a; frames 01, D4.05, D4.06; O1-14, 39, 64). Every assertion of ui/e2e/readiness.spec.ts's
// case "each choice shows ready, no key or get with its size, …" (retired in
// scripts/e2e-retired/b2a.tsv), with the recipient not approved that task B0a added; and the
// preparation half of its paid-run case, whose stale start and completion task B3 carries.
import { expect, test } from "./fixtures";
import { give, openForm, runButton } from "./form";

test("each choice says ready, no key, get with its size or not approved; a not-ready choice is pickable and Run says what is missing", async ({ page, host }) => {
  // A segmenter of the catalogue that is not installed: GET with its size.
  await openForm(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", "ready.png", 90);
  await page.locator("#field-prompt").fill("the hose");
  const run = runButton(page);
  await expect(run).toBeEnabled();
  await page.locator("#field-backend").click();
  const segmenter = page.getByRole("radiogroup", { name: "Model" });
  await expect(segmenter.locator("label", { hasText: "local-seg" })).toContainText("READY");
  await expect(segmenter.locator("label", { hasText: "sam3" })).toContainText(/GET · \d/);
  await segmenter.locator("label", { hasText: "sam3" }).click();
  await expect(run).toBeDisabled();
  await expect(page.locator(".run-dock__said")).toContainText("segment");
  // A filler whose recipient the config does not approve: NOT APPROVED, and Approve… on the form.
  await page.locator("#field-backend").click();
  await page.getByRole("radiogroup", { name: "Model" }).locator("label", { hasText: "local-seg" }).click();
  await expect(run).toBeEnabled();
  await page.locator("#field-filler").click();
  const filler = page.getByRole("radiogroup", { name: "Filler" });
  await expect(filler.locator("label", { hasText: "cloud-fill" })).toContainText("READY");
  await expect(filler.locator("label", { hasText: "remote-fill" })).toContainText("NOT APPROVED");
  await filler.locator("label", { hasText: "remote-fill" }).click();
  await expect(run).toBeDisabled();
  await expect(page.locator(".run-dock__said")).toContainText("fill");
  await expect(page.getByRole("link", { name: "Approve…" })).toHaveAttribute("href", "#/models?approve=fill.remote-fill");
  // A judge whose key is not set: NO KEY, and Run says so once it is picked.
  await page.goto(`${host.address}#/k/squint/reality-checks`);
  await give(page, "candidate", "judged.png", 92);
  await expect(run).toBeEnabled();
  await page.locator("#field-judge").click();
  const judge = page.getByRole("radiogroup", { name: "Judge" });
  await expect(judge.locator("label", { hasText: "cloud-judge" })).toContainText("READY");
  await expect(judge.locator("label", { hasText: "keyless-judge" })).toContainText("NO KEY");
  await judge.locator("label", { hasText: "keyless-judge" }).click();
  await expect(run).toBeDisabled();
  await expect(page.locator(".run-dock__said")).toContainText("judge");
});

test("a paid run shows each need's bound and the total before Run", async ({ page, host }) => {
  await openForm(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", "paid.png", 91);
  await page.locator("#field-prompt").fill("the hose");
  const plan = page.getByRole("region", { name: "Plan" });
  await expect(plan).toContainText("fill");
  await expect(plan).toContainText("$0.04");
  await expect(plan.locator(".run-dock__row--total")).toContainText(/Up to\s*\$0\.0/);
  // The cost review: the most it can cost, what is left after, and Run says the price.
  const review = page.getByRole("region", { name: "RUN DOCK · FITS" });
  await expect(review).toContainText(/At most\s*\$0\.0\d+ · 1 fill/);
  await expect(review).toContainText("Left after");
  await expect(runButton(page)).toHaveText(/Run · up to \$0\.0/);
  await expect(runButton(page)).toBeEnabled();
});
