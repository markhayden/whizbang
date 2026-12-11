// Chain replay (plan mU, task B9a; frame D3.9): a chain of a removal and its check, bundled
// and taken in, replayed one ordinary run a step, each step reviewed as a draft and run only
// when Run is pressed, its linked input bound to the new run of the step before; Stop, and
// a reopened tab; and a link whose output count changed, which stops the chain and says why.
// Carried from ui/e2e/chain.spec.ts, with Compare last step on the finished chain's card
// (plan mU, task P1).
import { expect, test } from "./fixtures";
import { give, openForm } from "./form";
import { script } from "./models";
import { api, runOf, runWhenReady, type Recorded } from "./run";
import { bundledVia, chainVia } from "./bundled";

type Replayed = Recorded & { replayed: { run: string; bundle: { digest: string; step: number } | null; mode: string } | null };

test.afterEach(async ({ request, host }) => {
  await script(request, host, "reset");
});

/** The chain page's Run, once its cost has been reviewed. */
async function runStep(page: import("@playwright/test").Page, step: number): Promise<string> {
  const run = page.getByRole("button", { name: new RegExp(`^Run step ${step} · `) });
  await expect(run).toBeEnabled();
  await run.click();
  await expect(page).toHaveURL(/#\/run\//);
  await expect(page.locator(".run-main .answer, .run-main .callout").first()).toBeVisible();
  return runOf(page);
}

test("removal and check replay a step at a time and bind the new output", async ({ page, request, host }) => {
  const chain = await chainVia(request, host, 71, "the hose");
  const digest = await bundledVia(request, host, [chain.removal, chain.check]);
  // The bundle's page shows its steps and their link, and starts the chain.
  await openForm(page, host, `#/bundles/${digest}`);
  const card = page.locator(".bundles-card--shown");
  await expect(card).toContainText("A chain of 2 steps");
  await expect(card).toContainText("step 1 replays offline");
  await expect(card).toContainText("↳ link: 1's image → 2's");
  await card.getByRole("button", { name: "Replay a step at a time" }).click();
  await expect(page).toHaveURL(new RegExp(`#/chain/${digest}$`));
  await expect(page.locator(".chain-step--review")).toContainText("1 · Remove what you name");
  await expect(page.locator(".chain-draft__line")).toContainText("draft · step 1 of Remove what you name · nothing runs until you press Run");
  // Opening a step runs nothing.
  expect((await api<{ runs: unknown[] }>(request, host, "/api/runs?open=1")).runs).toHaveLength(0);
  // Changed in its form (another picture), and run there as the chain's step.
  await page.getByRole("button", { name: "Change in the form…" }).click();
  await expect(page).toHaveURL(/#\/k\/rascal\/remove_prompt$/);
  await expect(page.locator(".task-form__chain")).toContainText("step 1 of");
  await page.locator(".task-field[data-field=image]").getByRole("button", { name: "Change" }).click();
  await give(page, "image", "chain-other.png", 72);
  const first = await runWhenReady(page);
  // Its result names the chain: Continue opens step 2.
  const ties = page.getByRole("region", { name: "The chain" });
  await expect(ties.locator(".chain-card__title")).toHaveText("Step 1 · Remove what you name ended");
  await expect(ties).toContainText("Its outputs go to step 2, Check an edit.");
  await ties.getByRole("link", { name: "Continue to step 2" }).click();
  await expect(page).toHaveURL(new RegExp(`#/chain/${digest}$`));
  await expect(page.locator(".chain-step--ended")).toContainText(first.slice(0, 6));
  // Step 2's candidate is step 1's new output, which differs from the one recorded.
  await expect(page.locator(".chain-binding--differs")).toContainText("differs from recorded");
  const second = await runStep(page, 2);
  await expect(page.getByRole("region", { name: "The chain" })).toContainText("Chain done");
  // Each step's run is an ordinary run that names the bundle and its step.
  const made = await api<Replayed>(request, host, `/api/runs/${first}/record`);
  const checked = await api<Replayed>(request, host, `/api/runs/${second}/record`);
  expect(made.replayed?.bundle).toEqual({ digest, step: 0 });
  expect(checked.replayed?.bundle).toEqual({ digest, step: 1 });
  const output = made.outputs.find((one) => one.port === "image")!.id;
  expect(checked.inputs.map((one) => one.id)).toContain(output);
  // The check's call is the recorded one: its job, requirements and all.
  const recorded = await api<Replayed>(request, host, `/api/runs/${chain.check}/record`);
  const job = (record: Recorded) => record.arguments.find((one) => one.name === "job")?.value;
  expect(job(checked)).toBe(job(recorded));
  // Compare last step: the last step's new run beside the run the bundle recorded for it,
  // which this store holds (plan mU, task P1).
  await page.getByRole("region", { name: "The chain" }).getByRole("link", { name: "Compare last step" }).click();
  await expect(page).toHaveURL(new RegExp(`#/compare/${chain.check}/${second}$`));
});

test("stop leaves the chain and a reopened tab finds its runs", async ({ page, request, host }) => {
  const chain = await chainVia(request, host, 73, "the cup");
  const digest = await bundledVia(request, host, [chain.removal, chain.check]);
  await openForm(page, host, `#/chain/${digest}`);
  const first = await runStep(page, 1);
  const ties = page.getByRole("region", { name: "The chain" });
  await ties.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(ties).toContainText("You stopped this chain here");
  // Another tab of the same page: the chain is read again from its bundle and its runs.
  const other = await page.context().newPage();
  await openForm(other, host, `#/chain/${digest}`);
  await expect(other.locator(".chain-step--ended")).toHaveCount(1);
  await expect(other.locator(".chain-step--ended")).toContainText(first.slice(0, 6));
  await expect(other.locator(".chain-step--stopped")).toHaveCount(1);
  await expect(other.getByRole("button", { name: "Go on with the chain" })).toBeVisible();
  // Nothing ran on its own: one run of the chain, and nothing going.
  expect((await api<{ runs: unknown[] }>(request, host, "/api/runs?open=1")).runs).toHaveLength(0);
  expect((await api<{ runs: Array<{ run: string }> }>(request, host, "/api/runs?replayed=only")).runs.map((one) => one.run)).toContain(first);
  // Going on opens step 2 again, bound to step 1's run.
  await other.getByRole("button", { name: "Go on with the chain" }).click();
  await expect(other.locator(".chain-step--review")).toContainText("2 ·");
  await other.close();
});

test("a link whose output count changed stops the chain and says why", async ({ page, request, host }) => {
  const chain = await chainVia(request, host, 75, "the rake");
  const digest = await bundledVia(request, host, [chain.removal, chain.check]);
  await openForm(page, host, `#/chain/${digest}`);
  // Step 1 runs again and finds nothing: it makes no picture where the recorded run made one.
  await script(request, host, "nothing");
  await expect(page.getByRole("button", { name: /^Run step 1 · / })).toBeEnabled();
  const first = await runStep(page, 1);
  await script(request, host, "reset");
  await page.getByRole("region", { name: "The chain" }).getByRole("link", { name: "Continue to step 2" }).click();
  // Step 2 is not opened: the chain stops there, the step says why, naming both counts.
  await expect(page.locator(".chain-step--blocked")).toContainText("2 ·");
  const failed = page.locator(".step-failed");
  await expect(failed).toContainText("2 · Check an edit didn't run");
  await expect(failed).toContainText(`step 1's new run ${first} made no output there, where the recorded run made 1`);
  await expect(page.getByRole("button", { name: /^Run step/ })).toHaveCount(0);
  expect((await api<{ runs: unknown[] }>(request, host, "/api/runs?open=1")).runs).toHaveLength(0);
});
