// Running a task from the workspace and following it (plan m5, task W1; SPEC.md section 7,
// "Run both tools", row 1 of the plan's acceptance table).
import { expect, test } from "./fixtures";
import { api, file, give, openAt, picture, runOf, runWhenReady, script } from "./play";

/** The five use cases of squint, each a task of its own. */
const USE_CASES = ["source-fidelity", "reference-consistency", "reality-checks", "brief-compliance", "product-fidelity"];

test.afterEach(async ({ request, host }) => {
  await script(request, host, "reset");
});

test("a rascal task runs from a picture and words to a result", async ({ page, host }) => {
  await openAt(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", file("porch.png", 1));
  await page.locator("#field-prompt").fill("the hose");
  await runWhenReady(page);
  await expect(page.locator(".tag", { hasText: "DONE" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Result" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".canvas__picture")).toBeVisible();
});

test("a squint task runs from two pictures and a brief to a verdict", async ({ page, host }) => {
  await openAt(page, host, "#/k/squint/source-fidelity");
  await give(page, "candidate", file("edited.png", 2));
  await give(page, "source", file("source.png", 3));
  await page.locator("#field-brief").fill("Keep the fence as it was.");
  await runWhenReady(page);
  await expect(page.locator(".tag", { hasText: "PASS" })).toBeVisible();
});

test("progress shows each step as it starts and ends", async ({ page, request, host }) => {
  await script(request, host, "hold");
  await openAt(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", file("steps.png", 4));
  await page.locator("#field-prompt").fill("the hose");
  await runWhenReady(page);
  // The segmenter is held: its step is running, and the fill is still to come.
  await expect(page.locator('.step-list [data-state="running"]')).toContainText("segment");
  await expect(page.locator('.step-list [data-state="waiting"]', { hasText: "fill" })).toBeVisible();
  await script(request, host, "release");
  await expect(page.locator(".tag", { hasText: "DONE" })).toBeVisible();
  await expect(page.locator('.step-list [data-state="done"]', { hasText: "segment" })).toBeVisible();
  await expect(page.locator('.step-list [data-state="done"]', { hasText: "fill" })).toBeVisible();
  await expect(page.locator('.step-list [data-state="running"], .step-list [data-state="waiting"]')).toHaveCount(0);
});

test("the running step list shows a step running and an attempt started before the run ends", async ({ page, request, host }) => {
  // The judge fails each check, and every request is held: each release lets the requests
  // waiting then go on and holds the next, until the loop has started its second attempt.
  await script(request, host, "fail,hold");
  await openAt(page, host, "#/k/rascal/remove_checked");
  await give(page, "image", file("loop.png", 5));
  await page.locator("#field-prompt").fill("the hose");
  await runWhenReady(page);
  await expect(page.locator('.step-list [data-state="running"]').first()).toBeVisible();
  const divider = page.locator(".step-list__attempt", { hasText: "ATTEMPT 2" });
  for (let tries = 0; tries < 16 && !(await divider.isVisible()); tries += 1) {
    await script(request, host, "release,hold");
    await divider.waitFor({ state: "visible", timeout: 1_000 }).catch(() => undefined);
  }
  await expect(divider).toBeVisible();
  await expect(page.locator(".workspace__title-row .tag", { hasText: "RUNNING" })).toBeVisible();
  await expect(page.locator('.step-list [data-state="running"]').last()).toBeVisible();
  await script(request, host, "reset");
  await expect(page.locator(".workspace__title-row .tag", { hasText: /PASS|FAIL|DONE/ })).toBeVisible();
});

test("each of the five squint use cases runs from its form", async ({ page, context, host }) => {
  // Two tabs, each running its share of the use cases one after another: each tab waits
  // for one picture's upload before it gives the next, so the two stay within the host's
  // two uploads at once, and at most two runs go at once, within its four.
  const other = await context.newPage();
  // A picture given, and its upload answered, before the next is given.
  const sent = async (tab: typeof page, field: string, given: ReturnType<typeof file>) => {
    const answered = tab.waitForResponse((response) => response.url().includes("/api/pictures?name=") && response.request().method() === "POST");
    await give(tab, field, given);
    expect((await answered).status(), field).toBe(201);
  };
  const lane = async (tab: typeof page, cases: string[], seed: number) => {
    await openAt(tab, host, "#/");
    for (const useCase of cases) {
      await tab.goto(`${host.address}#/k/squint/${useCase}`);
      await sent(tab, "candidate", file(`${useCase}.png`, (seed += 1)));
      if (await tab.locator("#field-source").count()) await sent(tab, "source", file("source.png", (seed += 1)));
      if (await tab.locator("#field-references").count()) await sent(tab, "references", file("reference.png", (seed += 1)));
      if (await tab.locator("#field-brief").count()) await tab.locator("#field-brief").fill("A kitchen with a window, and no person in it.");
      await runWhenReady(tab);
      await expect(tab.locator(".tag", { hasText: "PASS" }), useCase).toBeVisible();
    }
  };
  try {
    await Promise.all([lane(page, USE_CASES.filter((_, at) => at % 2 === 0), 10), lane(other, USE_CASES.filter((_, at) => at % 2 === 1), 30)]);
  } finally {
    await other.close();
  }
});

test("a value the field does not take keeps Run off, and what runs is the value shown (finding O1-33)", async ({ page, request, host }) => {
  const starts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/runs") starts.push(request.postData() ?? "");
  });
  await openAt(page, host, "#/k/squint/resize");
  await give(page, "image", { name: "wide.png", mimeType: "image/png", buffer: picture(71, 1024, 512) });
  const edge = page.locator("#field-long_edge");
  const run = page.locator(".workspace__run .button--primary");
  await edge.fill("256");
  await expect(run).toBeEnabled();
  // 32 is under the least the field takes: Run goes off at once, saying so, and nothing is sent.
  await edge.fill("32");
  await expect(page.locator(".field:has(#field-long_edge)")).toContainText("At least 64.");
  await expect(run).toBeDisabled();
  const before = (await api<{ runs: unknown[] }>(request, host, "/api/runs")).runs.length;
  await page.keyboard.press("ControlOrMeta+Enter");
  // A start would be sent at once: a moment later, none was sent, the host holds no new
  // run, and the page is still the form.
  await page.waitForTimeout(500);
  expect(starts).toEqual([]);
  expect((await api<{ runs: unknown[] }>(request, host, "/api/runs")).runs).toHaveLength(before);
  await expect(page).toHaveURL(/#\/k\/squint\/resize/);
  await expect(run).toBeDisabled();
  // A value it takes, and Run pressed as soon as it can be: the run is of that value.
  await edge.fill("128");
  await runWhenReady(page);
  expect(starts.length).toBeGreaterThanOrEqual(1);
  for (const one of starts) expect(JSON.parse(one).arguments.long_edge).toBe(128);
});

test("stop ends the run as cancelled and nothing is committed", async ({ page, request, host }) => {
  await script(request, host, "hold");
  await openAt(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", file("stop.png", 20));
  await page.locator("#field-prompt").fill("the hose");
  await runWhenReady(page);
  await expect(page.locator('.step-list [data-state="running"]')).toBeVisible();
  await page.getByRole("button", { name: "Stop run" }).click();
  await expect(page.locator(".tag", { hasText: "CANCELLED" })).toBeVisible();
  const ended = await api<{ outcome: string; outputs?: unknown[] }>(request, host, `/api/runs/${runOf(page)}`);
  expect(ended.outcome).toBe("cancelled");
  expect(ended.outputs ?? []).toEqual([]);
  await expect(page.getByRole("tab", { name: "Result" })).toHaveCount(0);
});

test("a prompt that matches nothing says so plainly, shows the original, and the run keeps its outcome", async ({ page, request, host }) => {
  await script(request, host, "nothing");
  await openAt(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", file("vague.png", 61));
  await page.locator("#field-prompt").fill("the thing");
  await runWhenReady(page);
  await expect(page.locator(".result__nothing")).toHaveText('Nothing in the picture matched "the thing". Name what to remove more exactly.');
  await expect(page.locator(".workspace__title-row .tag")).toHaveText("ERROR · NOTHING FOUND");
  await expect(page.locator(".canvas__picture")).toBeVisible();
  // Presentation only: the record says what it said.
  const ended = await api<{ outcome: string }>(request, host, `/api/runs/${runOf(page)}/record`);
  expect(ended.outcome).toBe("invalid");
});

test("the top bar says what is spent of the allowance, and says it again once a paid run ends", async ({ page, host }) => {
  await openAt(page, host, "#/k/rascal/remove_prompt");
  const allowance = page.locator(".top-bar__allowance");
  await expect(allowance).toContainText("spent of $");
  const before = await allowance.textContent();
  await give(page, "image", file("spent.png", 63));
  await page.locator("#field-prompt").fill("the hose");
  await runWhenReady(page);
  await expect(page.locator(".workspace__title-row .tag", { hasText: "DONE" })).toBeVisible();
  // Four cents more, with no reload.
  const spent = (text: string | null) => Number(/\$([0-9.]+) spent/.exec(text ?? "")?.[1]);
  await expect.poll(async () => spent(await allowance.textContent()) - spent(before)).toBeCloseTo(0.04, 5);
});
