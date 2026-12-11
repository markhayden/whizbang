// History (plan mU, task B7; frame D3.3; SPEC.md section 7, "History that survives a restart;
// evidence that survives a reopen"): runs listed after the host is started again, with their
// result, cost and time; the filters by kit, result and words; and a finished run's evidence,
// the same after a restart. Carried from ui/e2e/history.spec.ts.
import { expect, test, withHost } from "./fixtures";
import { check, evidence, openAt, openReport, removal, withKeptHost } from "./kept";
import { script } from "./models";

test("listed after a restart with result, cost and time", async ({ page, request, pageDir }) => {
  await withKeptHost(pageDir, async (kept) => {
    const removed = await removal(request, kept.host, "porch.png", 31);
    const checked = await check(request, kept.host, "kitchen.png", 32);
    const host = await kept.restart();
    await openAt(page, host, "#/history");
    const rows = page.locator(".history__list [data-run]");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toHaveAttribute("data-run", checked);
    await expect(rows.nth(1)).toHaveAttribute("data-run", removed);
    await expect(rows.nth(1).locator(".run-row__task")).toHaveText("Remove what you name");
    await expect(rows.nth(1).locator(".run-row__asked")).toHaveText("the hose · porch.png");
    await expect(rows.nth(1).locator(".badge")).toHaveText("DONE");
    await expect(rows.nth(1).locator(".run-row__cost")).toHaveText("$0.04");
    await expect(rows.nth(1).locator(".run-row__time")).toHaveText(/^\d+\.\d s$/);
    await expect(rows.nth(0).locator(".badge")).toHaveText("HELD");
    await expect(rows.nth(0).locator(".run-row__cost")).toHaveText("$0.002");
    await expect(page.locator(".history__foot")).toContainText("2 shown");
    // Opening a row opens its run.
    await rows.nth(1).locator(".run-row__open").click();
    await expect(page).toHaveURL(new RegExp(`#/run/${removed}$`));
  });
});

test("filters by kit, result and words", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    const garden = await removal(request, host, "garden.png", 33, "the garden hose");
    const held = await check(request, host, "hall.png", 34);
    await script(request, host, "fail");
    const failed = await check(request, host, "attic.png", 35);
    await script(request, host, "reset");
    await openAt(page, host, "#/history");
    const rows = page.locator(".history__list [data-run]");
    const ids = () => rows.evaluateAll((all) => all.map((one) => one.getAttribute("data-run") ?? ""));
    await expect.poll(ids).toEqual([failed, held, garden]);
    const foot = page.locator(".history__foot");
    await expect(foot).toContainText("3 shown");
    await page.getByRole("group", { name: "Kit" }).getByRole("button", { name: "Squint" }).click();
    await expect(page).toHaveURL(/#\/history\?kit=squint$/);
    await expect.poll(ids).toEqual([failed, held]);
    await page.getByLabel("Result").selectOption("fail");
    await expect(page).toHaveURL(/#\/history\?kit=squint&result=fail$/);
    await expect.poll(ids).toEqual([failed]);
    await expect(rows.first().locator(".badge")).toHaveText("FAILED");
    await expect(foot).toContainText("1 shown");
    await page.getByRole("group", { name: "Kit" }).getByRole("button", { name: "All kits" }).click();
    await page.getByLabel("Result").selectOption("");
    await expect(page).toHaveURL(/#\/history$/);
    await page.locator("#history-words").fill("GARDEN");
    await expect(page).toHaveURL(/#\/history\?words=GARDEN$/);
    await expect.poll(ids).toEqual([garden]);
    await expect(rows.first().locator(".run-row__asked")).toContainText("the garden hose");
    // The filter is in the address: a reload finds the same runs.
    await page.reload();
    await expect.poll(ids).toEqual([garden]);
    await expect(page.locator("#history-words")).toHaveValue("GARDEN");
  });
});

test("a finished run's evidence is the same after a restart", async ({ page, request, pageDir }) => {
  await withKeptHost(pageDir, async (kept) => {
    await script(request, kept.host, "fail,placed");
    const run = await check(request, kept.host, "evidence.png", 36);
    await script(request, kept.host, "reset");
    const before = await evidence(await openReport(page, kept.host, run));
    expect(before.places).toBe(1);
    expect(before.text.toLowerCase()).toContain("findings");
    expect(before.pictures.length).toBeGreaterThan(0);
    const host = await kept.restart();
    // Reopened from its run's page, after the restart.
    await openAt(page, host, `#/run/${run}`);
    await expect(page.locator(".run-main .badge").first()).toHaveText("FAILED");
    await page.locator(".run-side__foot").getByRole("link", { name: "Report" }).click();
    await expect(page).toHaveURL(new RegExp(`#/run/${run}/report$`));
    expect(await evidence(page.frameLocator("iframe.isolated-frame"))).toEqual(before);
  });
});
