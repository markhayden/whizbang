// Models (plan mU, task B8; frames D3.5 and D6.3; SPEC.md section 7, "Model installation from
// the interface"): Get with its progress in bytes of bytes (task B0f), a second Get attached,
// Cancel, Remove of a model in use, the keys never shown, and the allowance changed only with
// the amount and the word reset. Every assertion of ui/e2e/models.spec.ts's five cases
// (retired in scripts/e2e-retired/b8.tsv), the first now counting bytes. The model installed
// is the fixture's `pocket`, whose files a fake download serves from memory; no real model
// is ever fetched. Each case runs a host of its own, so no case sees another's install.
import { expect, test, withHost } from "./fixtures";
import { call, openModels, row, script } from "./models";

/** The fixture's made-up key of `cloud-fill` (crates/whizbang/examples/play_fixture.rs). */
const KEY = ["made", "up", "fixture", "key", "0123456789"].join("-");

test("get installs a model with its progress in bytes, and a second get attaches to the same install", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await script(request, host, "hold-install");
    await openModels(page, host);
    const pocket = row(page, "pocket");
    await pocket.getByRole("button", { name: "Get" }).click();
    // Held after its first file, 600 bytes of the three's 5,596.
    await expect(pocket).toContainText("600 B of 5.6 KB");
    await expect(pocket.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "11");
    await expect(pocket.getByRole("button", { name: "Cancel" })).toBeVisible();
    const second = await call(request, host, "POST", "api/models/pocket/get");
    expect(second.status()).toBe(200);
    expect(await second.json()).toMatchObject({ attached: true });
    await script(request, host, "release-install");
    await expect(pocket).toContainText("READY");
    await expect(pocket.getByRole("button", { name: "Remove" })).toBeVisible();
  });
});

test("cancel leaves the earlier install in place", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await script(request, host, "hold-install");
    await openModels(page, host);
    const pocket = row(page, "pocket");
    await pocket.getByRole("button", { name: "Get" }).click();
    await expect(pocket).toContainText("600 B of 5.6 KB");
    await pocket.getByRole("button", { name: "Cancel" }).click();
    // Before the install there was none: after the cancel there is none, and Get again.
    await expect(pocket).toContainText("the install was cancelled; what was installed before is as it was");
    await expect(pocket.getByRole("button", { name: "Get" })).toBeVisible();
    const listed = await (await call(request, host, "GET", "api/models")).json();
    expect(listed.models.find((model: { name: string }) => model.name === "pocket")).toMatchObject({ state: "not_installed", files_done: null, bytes_done: null });
    await script(request, host, "release-install");
  });
});

test("remove of a model in use answers busy and the model stays", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await openModels(page, host);
    const pocket = row(page, "pocket");
    await pocket.getByRole("button", { name: "Get" }).click();
    await expect(pocket).toContainText("READY");
    await script(request, host, "use-model");
    await pocket.getByRole("button", { name: "Remove" }).click();
    await expect(pocket.getByRole("group", { name: "Remove pocket" })).toContainText("Its files are deleted");
    await pocket.getByRole("button", { name: "Remove pocket" }).click();
    await expect(pocket.getByRole("alert")).toContainText("not removed");
    await expect(pocket).toContainText("READY");
    await script(request, host, "let-model-go");
    await pocket.getByRole("button", { name: "Remove" }).click();
    await pocket.getByRole("button", { name: "Remove pocket" }).click();
    await expect(pocket.getByRole("button", { name: "Get" })).toBeVisible();
  });
});

test("no key is shown for a backend without one and no key is ever in the page", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    const answers: string[] = [];
    page.on("response", async (response) => {
      try {
        answers.push(await response.text());
      } catch {
        // A response with no body to read (a redirect) holds no key.
      }
    });
    await openModels(page, host);
    const cloud = page.locator(".models-panel", { has: page.getByRole("heading", { name: "In the cloud" }) });
    await expect(row(page, "cloud-fill")).toContainText("KEY SET");
    await expect(row(page, "keyless-judge")).toContainText("NO KEY");
    await expect(row(page, "cloud-judge")).toContainText("READY");
    // The sign-in SAM 3's download needs is not named in the fixture's config: no Get.
    await expect(row(page, "sam3")).toContainText("NOT SET UP");
    await expect(row(page, "sam3").getByRole("button", { name: "Get" })).toHaveCount(0);
    await row(page, "keyless-judge").getByRole("button", { name: "How to add" }).click();
    await expect(page.locator(".models-help")).toContainText("env file");
    // Nothing on the page takes a key, and nothing it shows or was sent holds one.
    await expect(cloud.locator("input")).toHaveCount(0);
    await expect(page.locator(".models-help input")).toHaveCount(0);
    const shown = await page.content();
    expect(shown).not.toContain(KEY);
    expect(shown).not.toContain("PLAYKIT_");
    for (const path of ["api/hello", "api/models", "api/backends", "api/spend", "api/egress"]) answers.push(await (await call(request, host, "GET", path)).text());
    for (const text of answers) {
      expect(text).not.toContain(KEY);
      expect(text).not.toContain(host.token);
    }
  });
});

test("a reset needs the amount and the word reset, and the allowance is then what is spent since it", async ({ page, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    // The run dock's "Change the allowance" lands on the allowance with its dialog open.
    await openModels(page, host, "#/models?allowance");
    const allowance = page.locator(".allowance-row");
    await expect(allowance).toContainText("left of $10.00");
    await expect(allowance.locator(".allowance-row__cap")).toContainText("Per run");
    const dialog = page.getByRole("dialog", { name: "Change the allowance" });
    await expect(dialog).toContainText("This starts a new count");
    await expect(page.getByLabel("New allowance, in US dollars")).toBeFocused();
    const start = dialog.locator(".allowance-dialog__start");
    await page.getByLabel("New allowance, in US dollars").fill("20");
    await expect(start).toBeDisabled();
    await page.getByLabel("Type reset to confirm").fill("Reset");
    await expect(start).toBeDisabled();
    await page.getByLabel("Type reset to confirm").fill("reset");
    await expect(start).toBeEnabled();
    await start.click();
    await expect(page.locator(".models-page__said")).toHaveText("A new count started: the allowance is $20.00 from now on.");
    const today = new Date().toISOString().slice(0, 10);
    await expect(allowance).toContainText(`$0.000 spent since ${today}`);
    await expect(allowance).toContainText("$20.00 left of $20.00");
    // The top bar's meter is read again.
    await expect(page.locator(".spend")).toContainText("of $20");
  });
});
