// Picking inputs in Chrome (plan mU, task B2b; frames D6.2, D1.3, D1.4): a list port in order
// within its count; an artifact port bound from the library and from a drop, each type read
// from the host, a mask dropped onto the picture; places drawn and segment's queries; a
// picture picked in search, whose mask port lists the store; and a field's library, which is
// Home's. Every assertion of ui/e2e/inputs.spec.ts's cases "a variadic port takes, orders
// and removes pictures within its count" and "an artifact port binds a picture from the
// library and from a drop", and the field's half of ui/e2e/home.spec.ts's "home lists the
// pictures of a store filled from the command line" (retired in scripts/e2e-retired/b2b.tsv);
// and the preparation halves of the old cases "a box and a stroke drawn on the canvas …" and
// "a picture picked in search starts a task, …", which go on to run until task B3 runs them
// to their end and retires them.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Page } from "@playwright/test";
import { BINARY, expect, startHost, stopHost, test } from "./fixtures";
import { give, openForm, runButton } from "./form";
import { file, grey, picture } from "./png";

const IDENTITY = /^sha256:[0-9a-f]{64}$/;

/** The arguments of the next preparation the page asks for whose arguments hold this; asked before what sends it. */
async function nextPrepared(page: Page, holds: (args: Record<string, unknown>) => boolean): Promise<Record<string, unknown>> {
  const argsOf = (body: string | null) => (JSON.parse(body ?? "{}") as { arguments?: Record<string, unknown> }).arguments ?? {};
  const sent = await page.waitForRequest((request) => new URL(request.url()).pathname === "/api/prepare" && holds(argsOf(request.postData())));
  return argsOf(sent.postData());
}

/** Drags across the picture through these fractions of its width and height, with shift held when asked. */
async function drag(page: Page, path: Array<[number, number]>, shift = false): Promise<void> {
  const box = await page.locator(".task-stage__marks").boundingBox();
  if (!box) throw new Error("no picture to draw on");
  const at = ([x, y]: [number, number]) => [box.x + box.width * x, box.y + box.height * y] as const;
  if (shift) await page.keyboard.down("Shift");
  await page.mouse.move(...at(path[0]!));
  await page.mouse.down();
  for (const point of path.slice(1)) await page.mouse.move(...at(point), { steps: 4 });
  await page.mouse.up();
  if (shift) await page.keyboard.up("Shift");
}

/** Files dropped on an element, as a person drops them from the desktop. */
async function dropFiles(page: Page, selector: string, files: Array<{ name: string; buffer: Buffer }>): Promise<void> {
  const sent = files.map((one) => ({ name: one.name, bytes: one.buffer.toString("base64") }));
  const transfer = await page.evaluateHandle((given) => {
    const data = new DataTransfer();
    for (const one of given) data.items.add(new File([Uint8Array.from(atob(one.bytes), (c) => c.charCodeAt(0))], one.name, { type: "image/png" }));
    return data;
  }, sent);
  await page.locator(selector).dispatchEvent("drop", { dataTransfer: transfer });
}

test("a list port takes, orders and removes within its count", async ({ page, host }) => {
  await openForm(page, host, "#/k/squint/reference-consistency");
  await give(page, "candidate", "edited.png", 39);
  const field = page.locator(".task-field[data-field=references]");
  await expect(field.locator(".task-field__aside")).toHaveText("0 of 1 to 8");
  // Each upload answered, counted as they come.
  const uploads = (count: number) =>
    new Promise<void>((done) => {
      let seen = 0;
      const one = (response: import("@playwright/test").Response) => {
        if (!response.url().includes("/api/pictures") || response.request().method() !== "POST") return;
        seen += 1;
        if (seen === count) {
          page.off("response", one);
          done();
        }
      };
      page.on("response", one);
    });
  let answered = uploads(3);
  await page.locator("input[type=file]#field-references").setInputFiles([file("a.png", 40), file("b.png", 41), file("c.png", 42)]);
  await answered;
  const items = field.locator(".pick-list__label");
  await expect(items).toHaveText(["a.png", "b.png", "c.png"]);
  await page.getByRole("button", { name: "Move c.png up" }).click();
  await expect(items).toHaveText(["a.png", "c.png", "b.png"]);
  await page.getByRole("button", { name: "Remove a.png" }).click();
  await expect(items).toHaveText(["c.png", "b.png"]);
  await expect(field.locator(".task-field__aside")).toHaveText("2 of 1 to 8");
  // Given up to its most: the add row goes, and every picture is sent, in order, by its identity.
  const sent = nextPrepared(page, (args) => Array.isArray(args.references) && args.references.length === 8);
  answered = uploads(6);
  await page.locator("input[type=file]#field-references").setInputFiles(Array.from({ length: 7 }, (_, at) => file(`more-${at}.png`, 50 + at)));
  await answered;
  await expect(items).toHaveCount(8);
  await expect(page.locator("input[type=file]#field-references")).toHaveCount(0);
  const references = (await sent).references as string[];
  expect(references.every((id) => IDENTITY.test(id))).toBe(true);
  expect(new Set(references).size).toBe(8);
});

test("an artifact port binds from the library and from a drop, each type read from the host", async ({ page, host }) => {
  await openForm(page, host, "#/k/rascal/remove_prompt");
  await page.locator("#field-prompt").fill("the hose");
  // A picture dropped on the field.
  const droppedSent = nextPrepared(page, (args) => typeof args.image === "string");
  const uploaded = page.waitForResponse((response) => response.url().includes("/api/pictures") && response.request().method() === "POST");
  await dropFiles(page, ".task-field[data-field=image] .pick-drop", [{ name: "dropped.png", buffer: picture(60) }]);
  expect((await uploaded).status()).toBe(201);
  const image = page.locator(".task-field[data-field=image]");
  await expect(image.locator(".task-picture__name")).toHaveText("dropped.png");
  const dropped = await droppedSent;
  expect(String(dropped.image)).toMatch(IDENTITY);
  // Changed, then picked again from the library: the same picture, by its name.
  await image.getByRole("button", { name: "Change" }).click();
  const pickedSent = nextPrepared(page, (args) => args.image === dropped.image);
  await image.getByRole("button", { name: "pick from the library" }).click();
  await page.getByRole("region", { name: "Pick the Picture" }).getByRole("button", { name: "dropped.png" }).first().click();
  await expect(page.getByRole("region", { name: "Pick the Picture" })).toHaveCount(0);
  await expect(image.locator(".task-picture__name")).toHaveText("dropped.png");
  expect((await pickedSent).image).toBe(dropped.image);
  // A grey mask dropped on the keep-out field is kept on that picture and bound to it.
  await page.locator(".task-keep__row").click();
  const maskSent = nextPrepared(page, (args) => typeof args.protect === "string");
  const kept = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/masks");
  await dropFiles(page, ".task-field[data-field=protect]", [{ name: "door mask.png", buffer: grey(1) }]);
  const answer = await kept;
  expect(answer.status()).toBe(201);
  expect(new URL(answer.url()).searchParams.get("onto")).toBe(dropped.image);
  const mask = (await answer.json()) as { id: string; onto: string };
  expect((await maskSent).protect).toBe(mask.id);
  await expect(page.locator(".task-field[data-field=protect] [aria-selected=true]")).toContainText("door mask.png");
  // Each type a port takes is read from the host's history: a band and a plan too.
  for (const [route, type] of [
    ["#/k/rascal/profile", "band_profile"],
    ["#/k/rascal/put", "plan"],
  ] as const) {
    const read = page.waitForResponse((response) => response.url().includes(`/api/runs?output=${type}&`));
    await page.goto(`${host.address}${route}`);
    expect((await read).status()).toBe(200);
    await expect(page.locator(".binding__box").first()).toBeVisible();
  }
});

test("box and stroke become the location the prepared call holds; click and drag become segment's query", async ({ page, host }) => {
  // A box on `remove`, past the picture's edge: cut to it, said, and committed as the location.
  await openForm(page, host, "#/k/rascal/remove");
  await give(page, "image", "boxed.png", 70);
  await expect(page.locator(".task-stage__marks")).toBeVisible();
  const boxedSent = nextPrepared(page, (args) => typeof args.location === "string");
  await drag(page, [
    [0.2, 0.2],
    [1.3, 0.7],
  ]);
  expect(String((await boxedSent).location)).toMatch(IDENTITY);
  await expect(page.locator(".task-field[data-field=location] .clipped")).toContainText(/trimmed to \d+ × \d+/);
  await expect(runButton(page)).toBeEnabled();
  // A stroke on `repair`, painted, and a straight piece shift-clicked after it.
  await page.goto(`${host.address}#/k/rascal/repair`);
  await give(page, "image", "scratched.png", 71);
  await expect(page.locator(".task-stage__marks")).toBeVisible();
  const strokedSent = nextPrepared(page, (args) => typeof args.stroke === "string");
  await drag(page, [
    [0.1, 0.5],
    [0.4, 0.45],
    [0.6, 0.55],
  ]);
  const stroked = String((await strokedSent).stroke);
  expect(stroked).toMatch(IDENTITY);
  const straightSent = nextPrepared(page, (args) => typeof args.stroke === "string" && args.stroke !== stroked);
  await drag(
    page,
    [
      [0.9, 0.2],
      [0.9, 0.2],
    ],
    true,
  );
  expect(String((await straightSent).stroke)).toMatch(IDENTITY);
  // Segment's query: a click is a point, a drag a box.
  await page.goto(`${host.address}#/k/rascal/segment`);
  await give(page, "image", "segmented.png", 72);
  await expect(page.locator(".task-stage__marks")).toBeVisible();
  await page.getByRole("button", { name: /^Point/ }).click();
  await drag(page, [
    [0.5, 0.5],
    [0.5, 0.5],
  ]);
  await expect(page.locator("#field-query")).toHaveValue(/^\d+ \d+$/);
  await expect(page.locator("#field-kind")).toHaveValue("point");
  await page.keyboard.press("b");
  const boxSent = nextPrepared(page, (args) => args.kind === "box");
  await drag(page, [
    [0.2, 0.2],
    [0.7, 0.8],
  ]);
  await expect(page.locator("#field-query")).toHaveValue(/^\d+ \d+ \d+ \d+$/);
  expect(String((await boxSent).query)).toMatch(/^\d+ \d+ \d+ \d+$/);
});

test("a picture picked in search fills the task's field and its mask port lists the store", async ({ page, host }) => {
  // A removal run to its end makes a mask in the store.
  await openForm(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", "picked.png", 73);
  await page.locator("#field-prompt").fill("the rake");
  await expect(runButton(page)).toBeEnabled();
  const started = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/runs" && response.request().method() === "POST");
  await runButton(page).click();
  const { run } = (await (await started).json()) as { run: string };
  await expect
    .poll(async () => page.evaluate(async ({ run, token }) => ((await (await fetch(`/api/runs/${run}?after=0`, { headers: { Authorization: `Bearer ${token}` } })).json()) as { state: string }).state, { run, token: host.token }), { timeout: 20_000 })
    .toBe("ended");
  // Picked in search, the picture opens a task with it given.
  await page.goto(`${host.address}#/`);
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByLabel("Search tools, tasks, examples and pictures").fill("picked.png");
  await page.getByRole("option", { name: /picked\.png/ }).first().click();
  await page.getByRole("region", { name: "Start a task with picked.png" }).getByRole("button", { name: /Protect a first edit/ }).click();
  await expect(page).toHaveURL(/#\/k\/rascal\/protect$/);
  await expect(page.locator(".task-field[data-field=image] .task-picture__name")).toHaveText("picked.png");
  // The mask port offers the removal's mask from the store, after a reload too, and binds it.
  await page.reload();
  const option = page.locator(".task-field[data-field=mask] [role=option]", { hasText: run });
  await expect(option).toHaveCount(1);
  await expect(option).toContainText("the rake");
  const sent = nextPrepared(page, (args) => typeof args.mask === "string");
  await option.locator("button").click();
  expect(String((await sent).mask)).toMatch(IDENTITY);
  await expect(option).toHaveAttribute("aria-selected", "true");
});

test("a field's library is Home's library", async ({ page, pageDir }) => {
  const store = mkdtempSync(join(tmpdir(), "whizbang-e2e-door-"));
  const files = mkdtempSync(join(tmpdir(), "whizbang-e2e-files-"));
  try {
    const cli = (...words: string[]) => execFileSync(resolve(BINARY), ["cli", ...words], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    writeFileSync(join(files, "ran.png"), picture(81));
    writeFileSync(join(files, "kept.png"), picture(82));
    cli("store", "import", "--picture", join(files, "ran.png"), "--store", store, "--create");
    cli("store", "import", "--picture", join(files, "kept.png"), "--store", store);
    const { host, child } = await startHost(store, pageDir);
    try {
      // Both pictures, though neither was given through the playground.
      await openForm(page, host, "#/k/rascal/remove_prompt");
      await page.locator(".task-field[data-field=image]").getByRole("button", { name: "pick from the library" }).click();
      const library = page.getByRole("region", { name: "Pick the Picture" });
      await expect(library.locator(".library-pick__tile")).toHaveCount(2);
      await expect(library).toContainText("2 pictures");
      await library.locator(".library-pick__tile").first().click();
      await expect(page.locator(".task-field[data-field=image] .task-picture__set")).toHaveCount(1);
      await expect(library).toHaveCount(0);
    } finally {
      await stopHost(child);
    }
  } finally {
    rmSync(store, { recursive: true, force: true });
    rmSync(files, { recursive: true, force: true });
  }
});
