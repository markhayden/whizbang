// A task run from its form to its end, on the run page (plan mU, task B3; frames 02, 03, 03b,
// 04, D2.4, D4.03; SPEC.md section 7, "Run both tools"). Every assertion of
// ui/e2e/run.spec.ts's nine cases, of ui/e2e/readiness.spec.ts's paid run past its
// preparation, and of ui/e2e/inputs.spec.ts's cases that run to their end (retired in
// scripts/e2e-retired/b3.tsv, whose header names where the new design differs); and the
// new case of a fill the config does not approve, stopped before it sends (O1-64).
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test, withHost } from "./fixtures";
import { give, openForm, runButton } from "./form";
import { script } from "./models";
import { picture } from "./png";
import { api, badge, bytesOf, runWhenReady, step, type Recorded } from "./run";

/** The five use cases of squint, each a task of its own. */
const USE_CASES = ["source-fidelity", "reference-consistency", "reality-checks", "brief-compliance", "product-fidelity"];

test.afterEach(async ({ request, host }) => {
  await script(request, host, "reset");
});

/** A removal of the hose from a new picture, its form filled. */
async function removal(page: Page, host: { address: string }, name: string, seed: number, words = "the hose"): Promise<void> {
  await page.goto(`${host.address}#/k/rascal/remove_prompt`);
  await give(page, "image", name, seed);
  await page.locator("#field-prompt").fill(words);
}

/** The arguments of the next preparation the page asks for whose arguments hold this; asked before what sends it. */
async function nextPrepared(page: Page, holds: (args: Record<string, unknown>) => boolean): Promise<Record<string, unknown>> {
  const argsOf = (body: string | null) => (JSON.parse(body ?? "{}") as { arguments?: Record<string, unknown> }).arguments ?? {};
  const sent = await page.waitForRequest((request) => new URL(request.url()).pathname === "/api/prepare" && holds(argsOf(request.postData())));
  return argsOf(sent.postData());
}

async function drag(page: Page, path: Array<[number, number]>): Promise<void> {
  const box = await page.locator(".task-stage__marks").boundingBox();
  if (!box) throw new Error("no picture to draw on");
  const at = ([x, y]: [number, number]) => [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...at(path[0]!));
  await page.mouse.down();
  for (const point of path.slice(1)) await page.mouse.move(...at(point), { steps: 4 });
  await page.mouse.up();
}

test("a rascal task from a picture and words to a result", async ({ page, host }) => {
  await openForm(page, host, "#/");
  await removal(page, host, "porch.png", 1);
  await runWhenReady(page);
  await expect(badge(page)).toHaveText("DONE");
  // The result opens on Swipe, what it made under the picture it was given (frame 05a, O1-45).
  await expect(page.getByRole("group", { name: "View" }).getByRole("button", { name: "Swipe ▾" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".viewer__img").first()).toBeVisible();
});

test("a squint task from two pictures and a brief to a verdict", async ({ page, host }) => {
  await openForm(page, host, "#/k/squint/source-fidelity");
  await give(page, "candidate", "edited.png", 2);
  await give(page, "source", "source.png", 3);
  await page.locator("#field-brief").fill("Keep the fence as it was.");
  await runWhenReady(page);
  // A check that passed holds (the glossary's word for a pass).
  await expect(badge(page)).toHaveText("HELD");
});

test("each of the five use cases runs from its form", async ({ page, context, host }) => {
  // Two tabs, each running its share of the use cases one after another: each waits for one
  // picture's upload before it gives the next, so the two stay within the host's two uploads
  // at once, and at most two runs go at once, within its four.
  const other = await context.newPage();
  const lane = async (tab: Page, cases: string[], seed: number) => {
    await openForm(tab, host, "#/");
    for (const useCase of cases) {
      await tab.goto(`${host.address}#/k/squint/${useCase}`);
      await give(tab, "candidate", `${useCase}.png`, (seed += 1));
      if (await tab.locator("input[type=file]#field-source").count()) await give(tab, "source", "source.png", (seed += 1));
      if (await tab.locator("input[type=file]#field-references").count()) await give(tab, "references", "reference.png", (seed += 1));
      if (await tab.locator("#field-brief").count()) await tab.locator("#field-brief").fill("A kitchen with a window, and no person in it.");
      await runWhenReady(tab);
      await expect(badge(tab), useCase).toHaveText("HELD");
    }
  };
  try {
    await Promise.all([lane(page, USE_CASES.filter((_, at) => at % 2 === 0), 10), lane(other, USE_CASES.filter((_, at) => at % 2 === 1), 30)]);
  } finally {
    await other.close();
  }
});

test("a value the field refuses keeps Run off and what runs is what is shown", async ({ page, request, host }) => {
  const starts: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "POST" && new URL(sent.url()).pathname === "/api/runs") starts.push(sent.postData() ?? "");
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
  const before = (await api<{ runs: unknown[] }>(request, host, "/api/runs")).runs.length;
  await page.keyboard.press("ControlOrMeta+Enter");
  // A start would be sent at once: a moment later, none was sent, the host holds no new run,
  // and the page is still the form.
  await page.waitForTimeout(500);
  expect(starts).toEqual([]);
  expect((await api<{ runs: unknown[] }>(request, host, "/api/runs")).runs).toHaveLength(before);
  await expect(page).toHaveURL(/#\/k\/squint\/resize/);
  await expect(run).toBeDisabled();
  // A value it takes, and Run pressed as soon as it can be: the run is of that value.
  await edge.fill("128");
  const id = await runWhenReady(page);
  expect(starts.length).toBeGreaterThanOrEqual(1);
  for (const one of starts) expect(JSON.parse(one).arguments.long_edge).toBe(128);
  await expect(badge(page)).toHaveText("DONE");
  expect((await api<{ arguments: Record<string, unknown> }>(request, host, `/api/runs/${id}`)).arguments.long_edge).toBe(128);
});

test("progress shows each step start and end", async ({ page, request, host }) => {
  await script(request, host, "hold");
  await openForm(page, host, "#/");
  await removal(page, host, "steps.png", 4);
  await runWhenReady(page);
  // The segmenter is held: its step is running, and the fill is still to come.
  await expect(step(page, "running")).toContainText("segment");
  await expect(step(page, "waiting", "fill")).toBeVisible();
  await expect(badge(page)).toHaveText(/^RUNNING · STEP 1 OF \d+$/);
  await expect(page.getByRole("progressbar", { name: "How far the run is" })).toHaveAttribute("aria-valuenow", "0");
  await script(request, host, "release");
  await expect(badge(page)).toHaveText("DONE");
  await expect(step(page, "done", "segment")).toBeVisible();
  await expect(step(page, "done", "fill")).toBeVisible();
  await expect(page.locator('.run-steps [data-state="running"], .run-steps [data-state="waiting"]')).toHaveCount(0);
});

test("the running step list shows an attempt started", async ({ page, request, host }) => {
  // The judge fails each check, and every request is held: each release lets the requests
  // waiting then go on and holds the next, until the loop has started its second attempt.
  await script(request, host, "fail,hold");
  await openForm(page, host, "#/k/rascal/remove_checked");
  await give(page, "image", "loop.png", 5);
  await page.locator("#field-prompt").fill("the hose");
  await runWhenReady(page);
  await expect(step(page, "running").first()).toBeVisible();
  const divider = page.locator(".run-steps__attempt", { hasText: "ATTEMPT 2" });
  for (let tries = 0; tries < 16 && !(await divider.isVisible()); tries += 1) {
    await script(request, host, "release,hold");
    await divider.waitFor({ state: "visible", timeout: 1_000 }).catch(() => undefined);
  }
  await expect(divider).toBeVisible();
  await expect(divider).toHaveAttribute("role", "separator");
  await expect(badge(page)).toHaveText(/^RUNNING/);
  await expect(step(page, "running").last()).toBeVisible();
  await script(request, host, "reset");
  await expect(badge(page)).toHaveText(/^(HELD|FAILED|DONE|NOT SURE)/);
});

test("stop ends cancelled and commits nothing", async ({ page, request, host }) => {
  await script(request, host, "hold");
  await openForm(page, host, "#/");
  await removal(page, host, "stop.png", 20);
  const id = await runWhenReady(page);
  await expect(step(page, "running")).toBeVisible();
  await page.getByRole("region", { name: "Plan" }).getByRole("button", { name: /^Stop/ }).click();
  await expect(badge(page)).toHaveText("CANCELLED");
  const ended = await api<{ outcome: string; outputs?: unknown[] }>(request, host, `/api/runs/${id}`);
  expect(ended.outcome).toBe("cancelled");
  expect(ended.outputs ?? []).toEqual([]);
  await expect(page.getByRole("group", { name: "View" }).getByRole("button", { name: "After" })).toHaveCount(0);
});

test("a prompt that matches nothing says so plainly", async ({ page, request, host }) => {
  await script(request, host, "nothing");
  await openForm(page, host, "#/");
  await removal(page, host, "vague.png", 61, "the thing");
  const id = await runWhenReady(page);
  const callout = page.locator(".run-main .callout");
  await expect(callout.locator(".callout__said")).toHaveText('Nothing in the picture matched "the thing". Name what to remove more exactly.');
  await expect(callout.locator(".badge")).toHaveText("ERROR");
  await expect(callout.locator(".callout__facts")).toContainText("nothing found");
  // The original is shown, and the engine's words are under Details, not the headline.
  await expect(page.locator(".viewer__img").first()).toBeVisible();
  await callout.getByRole("button", { name: "Details" }).click();
  await expect(callout.locator(".callout__engine")).toContainText("found nothing");
  // Presentation only: the record says what it said.
  expect((await api<{ outcome: string }>(request, host, `/api/runs/${id}/record`)).outcome).toBe("invalid");
});

test("a fill refused by egress stops before sending and says so", async ({ page, request, host }) => {
  // remote-fill's recipient is not approved: stopped before filling, the run makes its mask,
  // and the fill that is left would send where the config does not allow.
  await openForm(page, host, "#/");
  await removal(page, host, "egress.png", 64);
  await page.locator("#field-filler").click();
  await page.getByRole("radiogroup", { name: "Filler" }).locator("label", { hasText: "remote-fill" }).click();
  await page.locator("#field-stop").check();
  const id = await runWhenReady(page);
  const callout = page.locator(".run-main .callout");
  await expect(callout.locator(".badge")).toHaveText("STOPPED BEFORE SENDING");
  await expect(callout.locator(".callout__said")).toHaveText(/^https:\/\/remote-fill\.example\.org isn't approved to receive .+\. Nothing was sent\.$/);
  await expect(callout.getByRole("link", { name: "Approve remote-fill…" })).toHaveAttribute("href", "#/models?approve=fill.remote-fill");
  await expect(page.locator(".step-failed")).toContainText("fill didn't run");
  // Nothing was sent to the filler, and nothing charged for it.
  const record = await api<Recorded & { cost: { total: number; lines: Array<{ capability: string }> } }>(request, host, `/api/runs/${id}/record`);
  expect(record.cost.total).toBe(0);
  expect(record.cost.lines.map((line) => line.capability)).not.toContain("fill");
  expect(record.outputs.filter((output) => output.type === "image")).toEqual([]);
});

test("the top bar says spent of the allowance, again after a paid run", async ({ page, host }) => {
  await openForm(page, host, "#/");
  const counted = page.locator(".top-bar .spend__counted");
  await expect(page.locator(".top-bar .spend__of")).toContainText("of $");
  const before = await counted.textContent();
  await removal(page, host, "spent.png", 63);
  await runWhenReady(page);
  await expect(badge(page)).toHaveText("DONE");
  // Four cents more, with no reload.
  const spent = (text: string | null) => Number(/\$([0-9.]+)/.exec(text ?? "")?.[1]);
  await expect.poll(async () => spent(await counted.textContent()) - spent(before)).toBeCloseTo(0.04, 5);
});

test("a stale preparation's start is refused 409, prepared again, and the paid run then ends DONE", async ({ page, host }) => {
  await openForm(page, host, "#/");
  await removal(page, host, "paid.png", 91);
  await expect(page.getByRole("region", { name: "Plan" })).toContainText("$0.04");
  // The preparation the page holds goes stale before Run: the start carries a handle the
  // host no longer holds, and the host refuses it before anything is admitted.
  await page.route("**/api/runs", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as Record<string, unknown>;
    await route.continue({ postData: JSON.stringify({ ...body, handle: "f".repeat(32) }) });
  });
  const refused = page.waitForResponse((response) => response.url().endsWith("/api/runs") && response.request().method() === "POST");
  await runButton(page).click();
  expect((await refused).status()).toBe(409);
  await expect(page.getByRole("alert")).toContainText("prepared again");
  await expect(page).not.toHaveURL(/#\/run\//);
  await page.unroute("**/api/runs");
  await runWhenReady(page);
  await expect(badge(page)).toHaveText("DONE");
});

test("a drawn box and stroke run to a result whose location is the one drawn", async ({ page, request, host }) => {
  // A box on `remove`, run: the run is given the location drawn.
  await openForm(page, host, "#/k/rascal/remove");
  await give(page, "image", "boxed.png", 70);
  await expect(page.locator(".task-stage__marks")).toBeVisible();
  const boxedSent = nextPrepared(page, (args) => typeof args.location === "string");
  await drag(page, [
    [0.2, 0.2],
    [0.6, 0.7],
  ]);
  const boxed = await boxedSent;
  const id = await runWhenReady(page);
  await expect(badge(page)).toHaveText("DONE");
  expect((await api<{ arguments: Record<string, unknown> }>(request, host, `/api/runs/${id}`)).arguments.location).toBe(boxed.location);
  // A stroke on `repair`, run: the run is given the stroke drawn.
  await page.goto(`${host.address}#/k/rascal/repair`);
  await give(page, "image", "scratched.png", 71);
  await expect(page.locator(".task-stage__marks")).toBeVisible();
  const strokedSent = nextPrepared(page, (args) => typeof args.stroke === "string");
  await drag(page, [
    [0.1, 0.5],
    [0.4, 0.45],
    [0.8, 0.55],
  ]);
  const stroked = await strokedSent;
  const repaired = await runWhenReady(page);
  await expect(badge(page)).toHaveText("DONE");
  expect((await api<{ arguments: Record<string, unknown> }>(request, host, `/api/runs/${repaired}`)).arguments.stroke).toBe(stroked.stroke);
});

test("a picture changed on disk after sending leaves the run's input and result, after a reload too", async ({ page, request, host }) => {
  const folder = mkdtempSync(join(tmpdir(), "whizbang-e2e-disk-"));
  try {
    const path = join(folder, "garden.png");
    writeFileSync(path, picture(80));
    await openForm(page, host, "#/k/rascal/remove_prompt");
    const uploaded = page.waitForResponse((response) => response.url().includes("/api/pictures") && response.request().method() === "POST");
    await page.locator("input[type=file]#field-image").setInputFiles(path);
    expect((await uploaded).status()).toBe(201);
    await page.locator("#field-prompt").fill("the hose");
    const run = await runWhenReady(page);
    await expect(badge(page)).toHaveText("DONE");
    const ended = await api<{ arguments: { image: string }; outputs: Array<{ type: string; id: string }> }>(request, host, `/api/runs/${run}`);
    const input = await bytesOf(request, host, ended.arguments.image);
    const result = ended.outputs.find((output) => output.type === "image")!;
    const made = await bytesOf(request, host, result.id);
    // The file is changed, then gone: the run's input and result are the store's own.
    writeFileSync(path, picture(81));
    rmSync(path);
    await page.reload();
    await expect(badge(page)).toHaveText("DONE");
    await expect(page.locator(".viewer__img").first()).toBeVisible();
    expect((await bytesOf(request, host, ended.arguments.image)).equals(input)).toBe(true);
    expect((await bytesOf(request, host, result.id)).equals(made)).toBe(true);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("a picture picked in search runs, and the task then lists the run and its mask after a reload", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await openForm(page, host, "#/");
    await removal(page, host, "picked.png", 73, "the rake");
    const removed = await runWhenReady(page);
    await expect(badge(page)).toHaveText("DONE");
    const mask = (await api<Recorded>(request, host, `/api/runs/${removed}/record`)).outputs.find((output) => output.type === "mask")!.id;
    // Picked in search, the picture starts a task with it given.
    await page.goto(`${host.address}#/`);
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByLabel("Search tools, tasks, examples and pictures").fill("picked.png");
    await page.getByRole("option", { name: /picked\.png/ }).first().click();
    await expect(page).toHaveURL(/#\/\?picture=sha256:[0-9a-f]{64}$/);
    const picked = page.url().split("#")[1]!;
    const panel = page.getByRole("region", { name: "Start a task with picked.png" });
    await panel.getByRole("button", { name: /Protect a first edit/ }).click();
    await expect(page).toHaveURL(/#\/k\/rascal\/protect$/);
    await expect(page.locator(".task-field[data-field=image] .task-picture__name")).toHaveText("picked.png");
    // The mask port lists the removal and its mask from the store, after a reload too, and binds it.
    await page.reload();
    const option = page.locator(".task-field[data-field=mask] [role=option]", { hasText: removed });
    await expect(option).toHaveCount(1);
    await expect(option).toContainText("the rake");
    const sent = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/prepare" && (JSON.parse(request.postData() ?? "{}") as { arguments?: { mask?: string } }).arguments?.mask === mask);
    await option.locator("button").click();
    await sent;
    await expect(option).toHaveAttribute("aria-selected", "true");
    // The picture lists its earlier run, whose page shows its mask and its result.
    await page.goto(`${host.address}#${picked}`);
    await page.getByRole("region", { name: "Start a task with picked.png" }).locator(".picked__run", { hasText: removed.slice(0, 6) }).click();
    await expect(page).toHaveURL(new RegExp(`#/run/${removed}$`));
    await expect(badge(page)).toHaveText("DONE");
    await expect(page.getByRole("group", { name: "View" }).getByRole("button", { name: "Mask" })).toBeVisible();
    await page.getByRole("group", { name: "View" }).getByRole("button", { name: "After" }).click();
    await expect(page.locator(".viewer__img").first()).toBeVisible();
  });
});
