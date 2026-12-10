// Where pictures go, approved and revoked on Models (plan mU, task B8; frames D3.5 and D3.5b;
// owner decision O1-92; the host's routes of task B0b). Each case runs a host of its own,
// whose config is a temporary file beside its store: nothing here reads or writes a real
// config, and nothing leaves the machine.
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test, withHost, type Host } from "./fixtures";
import { give, openForm, runButton } from "./form";
import { call, openModels, recipient, row, script } from "./models";
import { picture } from "./png";

interface Listed {
  recipients: Array<{ key: string; origin: string; account: string | null; approved: string[]; table: { name: string } | null }>;
}

async function listed(request: APIRequestContext, host: Host): Promise<Listed> {
  const answer = await call(request, host, "GET", "api/egress");
  expect(answer.status()).toBe(200);
  return (await answer.json()) as Listed;
}

const REMOTE = "https://remote-fill.example.org";
const approvedOf = (list: Listed, name: string) => list.recipients.find((one) => one.table?.name === name || one.origin === name)?.approved;

test("approve makes the choice ready and revoke makes it not ready again", async ({ page, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await openForm(page, host, "#/k/rascal/remove_prompt");
    await give(page, "image", "egress.png", 61);
    await page.locator("#field-prompt").fill("the hose");
    await page.locator("#field-filler").click();
    const filler = page.getByRole("radiogroup", { name: "Filler" });
    await filler.locator("label", { hasText: "remote-fill" }).click();
    await expect(runButton(page)).toBeDisabled();
    // The form's Approve… opens Models on the review of the recipient remote-fill sends to.
    await page.getByRole("link", { name: "Approve…" }).click();
    const dialog = page.getByRole("dialog", { name: "Send pictures to remote-fill.example.org?" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("https://remote-fill.example.org");
    // It opens on Not now, so a stray Enter approves nothing.
    await expect(dialog.getByRole("button", { name: "Not now" })).toBeFocused();
    await dialog.getByRole("button", { name: "Approve remote-fill.example.org" }).click();
    await expect(page.locator(".models-page__said")).toContainText("Runs started from now on use it");
    await expect(recipient(page, REMOTE)).toContainText("APPROVED");
    // Back on the form, the same choice is ready and Run is on.
    await page.goBack();
    await expect(runButton(page)).toBeEnabled();
    await page.locator("#field-filler").click();
    await expect(page.getByRole("radiogroup", { name: "Filler" }).locator("label", { hasText: "remote-fill" })).toContainText("READY");
    // Revoked, it is not ready again.
    await page.goto(`${host.address}#/models`);
    await recipient(page, REMOTE).getByRole("button", { name: "Revoke" }).click();
    // Approved, it is named by the table the approval wrote.
    const revoke = page.getByRole("dialog", { name: "Stop sending to remote-fill-example-org?" });
    await expect(revoke).toContainText("a revoke cancels none");
    await revoke.getByRole("button", { name: "Revoke remote-fill-example-org" }).click();
    await expect(recipient(page, REMOTE)).toContainText("would receive");
    await page.goto(`${host.address}#/k/rascal/remove_prompt`);
    await expect(page.getByRole("heading", { level: 1, name: "Remove what you name" })).toBeVisible();
    await expect(runButton(page)).toBeDisabled();
    await page.locator("#field-filler").click();
    await expect(page.getByRole("radiogroup", { name: "Filler" }).locator("label", { hasText: "remote-fill" })).toContainText("NOT APPROVED");
  });
});

/** The judge choices of the check form, as the form says each is ready; the second time, its draft holds the picture. */
async function judges(page: Page, host: Host, seed?: number) {
  await openForm(page, host, "#/k/squint/reality-checks");
  if (seed !== undefined) await give(page, "candidate", "accounts.png", seed);
  await page.locator("#field-judge").click();
  return page.getByRole("radiogroup", { name: "Judge" });
}

test("two accounts that show alike are approved apart", async ({ page, request, pageDir }) => {
  await withHost(pageDir, ["--two-accounts"], async (host) => {
    // Models and the form say the same of each: alpha-2 is approved for your words alone, and
    // its judge sends pictures too, so it is not ready on the form and not in the pass colour here.
    let choices = await judges(page, host, 63);
    await expect(choices.locator("label", { hasText: "alpha-1" })).toContainText("NOT APPROVED");
    await expect(choices.locator("label", { hasText: "alpha-2" })).toContainText("NOT APPROVED");
    await page.goto(`${host.address}#/models`);
    await expect(row(page, "alpha-1")).toContainText("NOT APPROVED");
    await expect(row(page, "alpha-2")).toContainText("APPROVED IN PART");
    const one = recipient(page, "alpha-1");
    const two = recipient(page, "alpha-2");
    // Shown alike, as the engine prints them; the whole account is never in the page.
    await expect(one).toContainText("account acct...");
    await expect(two).toContainText("account acct...");
    await expect(two).toContainText("APPROVED");
    await one.getByRole("button", { name: "Approve… alpha-1" }).click();
    const dialog = page.getByRole("dialog", { name: "Send pictures to alpha-1?" });
    await expect(dialog.locator(".approve__fact", { hasText: /^Account/ })).toHaveText("Accountacct...");
    await dialog.getByRole("button", { name: "Approve alpha-1" }).click();
    await expect(one.getByRole("button", { name: "Revoke alpha-1" })).toBeVisible();
    await expect(row(page, "alpha-1")).toContainText("READY");
    await expect(row(page, "alpha-2")).toContainText("APPROVED IN PART");
    expect(await page.content()).not.toContain("acct-alpha");
    let list = await listed(request, host);
    expect(approvedOf(list, "alpha-1")?.length).toBeGreaterThan(0);
    expect(approvedOf(list, "alpha-2")).toEqual(["prompts"]);
    // The other one revoked: the first keeps its approval.
    await two.getByRole("button", { name: "Revoke alpha-2" }).click();
    await page.getByRole("dialog", { name: "Stop sending to alpha-2?" }).getByRole("button", { name: "Revoke alpha-2" }).click();
    await expect(two.getByRole("button", { name: "Revoke alpha-2" })).toHaveCount(0);
    list = await listed(request, host);
    expect(approvedOf(list, "alpha-2")).toEqual([]);
    expect(approvedOf(list, "alpha-1")?.length).toBeGreaterThan(0);
    await expect(one.getByRole("button", { name: "Revoke alpha-1" })).toBeVisible();
    await expect(row(page, "alpha-2")).toContainText("NOT APPROVED");
    choices = await judges(page, host);
    await expect(choices.locator("label", { hasText: "alpha-1" })).toContainText("READY");
    await expect(choices.locator("label", { hasText: "alpha-2" })).toContainText("NOT APPROVED");
  });
});

test("a config changed while the dialog is open asks for a fresh review", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    // Refused by the routes, whatever a page sends: classes beside the review, and a revoke
    // of a recipient approved for nothing; neither writes the config.
    const remote = (await listed(request, host)).recipients.find((one) => one.origin === "https://remote-fill.example.org")!;
    const ask = async () => ((await (await call(request, host, "POST", "api/egress/review", { recipient: remote.key })).json()) as { review: string }).review;
    const more = await call(request, host, "POST", "api/egress/approve", { review: await ask(), classes: ["source_images", "derived_images", "prompts", "evidence"] });
    expect(more.status()).toBe(400);
    const nothing = await call(request, host, "POST", "api/egress/revoke", { review: await ask() });
    expect(nothing.status()).toBe(409);
    expect(((await nothing.json()) as { error: string }).error).toContain("approves this recipient for nothing already");
    expect(approvedOf(await listed(request, host), REMOTE)).toEqual([]);
    await openModels(page, host);
    await recipient(page, REMOTE).getByRole("button", { name: "Approve…" }).click();
    const dialog = page.getByRole("dialog", { name: "Send pictures to remote-fill.example.org?" });
    await expect(dialog.getByRole("button", { name: "Approve remote-fill.example.org" })).toBeEnabled();
    // Another program saves the config while the dialog is open.
    await script(request, host, "touch-config");
    await dialog.getByRole("button", { name: "Approve remote-fill.example.org" }).click();
    // Refused: the dialog shuts, the list is read again, and the recipient is picked again.
    await expect(dialog).toHaveCount(0);
    const said = page.locator(".models-page__problem[role=alert]");
    await expect(said).toHaveText("the config changed since it was reviewed, and nothing was saved; review again The config changed since you opened this, so nothing was saved: pick the recipient again.");
    await expect(said).toBeFocused();
    expect(approvedOf(await listed(request, host), REMOTE)).toEqual([]);
    await recipient(page, REMOTE).getByRole("button", { name: "Approve…" }).click();
    await expect(said).toHaveCount(0);
    await dialog.getByRole("button", { name: "Approve remote-fill.example.org" }).click();
    await expect(recipient(page, REMOTE)).toContainText("APPROVED");
    expect(approvedOf(await listed(request, host), REMOTE)).toEqual(["source_images", "derived_images", "prompts"]);
  });
});

test("a run going keeps its approval after a revoke and the dialog names it", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await script(request, host, "hold");
    const sent = await request.post(`${host.address}api/pictures?name=going.png`, { headers: { Authorization: `Bearer ${host.token}`, Origin: host.origin, "Content-Type": "image/png" }, data: picture(62) });
    expect(sent.status()).toBe(201);
    const image = ((await sent.json()) as { id: string }).id;
    const args = { image, prompt: "the hose" };
    const prepared = (await (await call(request, host, "POST", "api/prepare", { action: "remove_prompt", arguments: args })).json()) as { ready: boolean; handle: string };
    expect(prepared.ready).toBe(true);
    const started = await call(request, host, "POST", "api/runs", { action: "remove_prompt", arguments: args, handle: prepared.handle, request_id: `e2e-egress-${Date.now()}` });
    expect(started.status()).toBe(201);
    const run = ((await started.json()) as { run: string }).run;
    await openModels(page, host);
    await recipient(page, "fill").getByRole("button", { name: "Revoke fill" }).click();
    const dialog = page.getByRole("dialog", { name: "Stop sending to fill?" });
    await expect(dialog.locator(".approve__going")).toHaveText(`Runs going: remove_prompt ${run}. They keep their approval and finish; a revoke cancels none.`);
    await dialog.getByRole("button", { name: "Revoke fill" }).click();
    await expect(page.locator(".models-page__said")).toContainText("runs going finish as they began");
    // The run admitted before the revoke finishes under its own snapshot; a new one is not ready.
    await script(request, host, "release");
    await expect
      .poll(async () => ((await (await call(request, host, "GET", `api/runs/${run}?after=0`)).json()) as { state: string }).state)
      .toBe("ended");
    const record = (await (await call(request, host, "GET", `api/runs/${run}/record`)).json()) as { outcome: string };
    expect(record.outcome).not.toMatch(/refused|error|cancelled/);
    const again = (await (await call(request, host, "POST", "api/prepare", { action: "remove_prompt", arguments: args })).json()) as { ready: boolean };
    expect(again.ready).toBe(false);
  });
});
