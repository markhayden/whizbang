// The task form in Chrome (plan mU, task B2a; frames 01 and D1.9; O1-06, 26, 27, 33): a value
// a field refuses keeps Run off and is never prepared, and what is prepared is what the form
// shows, the preparation half of ui/e2e/run.spec.ts's case "a value the field does not take
// keeps Run off, …" (task B3 runs it to its end and retires it); and check's form, whose use
// case is picked from a list and whose job is built from the pictures, never typed.
import { expect, test } from "./fixtures";
import { give, openForm, runButton } from "./form";

/** The arguments of every preparation the page asks for, in order. */
function prepared(page: import("@playwright/test").Page): Array<Record<string, unknown>> {
  const asked: Array<Record<string, unknown>> = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/prepare") asked.push((JSON.parse(request.postData() ?? "{}") as { arguments: Record<string, unknown> }).arguments);
  });
  return asked;
}

test("a value the field refuses keeps Run off and the prepared call is what is shown", async ({ page, host }) => {
  const asked = prepared(page);
  const starts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/runs") starts.push(request.postData() ?? "");
  });
  await openForm(page, host, "#/k/squint/resize");
  await give(page, "image", "wide.png", 71, [1024, 512]);
  const edge = page.locator("#field-long_edge");
  const run = runButton(page);
  await edge.fill("256");
  await expect(run).toBeEnabled();
  // 32 is under the least the field takes: Run goes off at once, saying so, and nothing is sent.
  await edge.fill("32");
  await expect(page.locator(".task-field:has(#field-long_edge)")).toContainText("At least 64.");
  await expect(run).toBeDisabled();
  await expect(page.locator(".run-dock__said")).toHaveText("At least 64.");
  await page.keyboard.press("ControlOrMeta+Enter");
  expect(starts).toEqual([]);
  await expect(page).toHaveURL(/#\/k\/squint\/resize/);
  // A value it takes: Run comes on once the call of that value is prepared, and no
  // preparation ever held the value refused.
  const answered = page.waitForResponse((response) => response.url().endsWith("/api/prepare") && JSON.parse(response.request().postData() ?? "{}").arguments?.long_edge === 128);
  await edge.fill("128");
  await answered;
  await expect(run).toBeEnabled();
  expect(asked.at(-1)?.long_edge).toBe(128);
  expect(asked.some((args) => args.long_edge === 32)).toBe(false);
  expect(starts).toEqual([]);
});

test("each of the five use cases builds its job from pictures and prepares ready", async ({ page, host }) => {
  const asked = prepared(page);
  await openForm(page, host, "#/k/squint/check");
  const useCase = page.getByLabel("Use case");
  await expect(useCase).toHaveValue("general");
  await expect(page.locator("#field-job")).toHaveCount(0);
  const run = runButton(page);
  const cases = ["source-fidelity", "reference-consistency", "reality-checks", "brief-compliance", "product-fidelity"];
  let seed = 40;
  for (const one of cases) {
    await useCase.selectOption(one);
    // The pictures this use case takes, given once each: a change of use case keeps them.
    if ((await page.locator("input[type=file]#field-candidate").count()) > 0) await give(page, "candidate", "edited.png", (seed += 1));
    if ((await page.locator("input[type=file]#field-source").count()) > 0) await give(page, "source", "source.png", (seed += 1));
    if ((await page.locator("input[type=file]#field-references").count()) > 0) await give(page, "references", "reference.png", (seed += 1));
    if (one === "brief-compliance") await page.locator("#field-brief").fill("A kitchen with a window, and no person in it.");
    await expect(run, one).toBeEnabled();
    const last = asked.at(-1) ?? {};
    const job = JSON.parse(String(last.job)) as { contract: string; use_case: string; images: Array<{ role: string }> };
    expect(job.contract, one).toBe("job/1");
    expect(job.use_case, one).toBe(one);
    expect(last.use_case, one).toBe(one);
    expect((last.images as string[]).length, one).toBe(job.images.length);
    expect(job.images[0]?.role, one).toBe("candidate");
  }
});
