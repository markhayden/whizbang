// Saved examples (plan mU, task B9b; frame D3b.1; O1 P16, O1-22, O1-29; the acceptance row "Saved
// examples in the playground"): saved from a run's page, listed on Saved examples, opened as a
// draft that runs nothing, after the host is started again and after the run it came from was
// deleted; and an unrun draft of its task replaced only on a yes given on the card.
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { BINARY, expect, test } from "./fixtures";
import { openForm } from "./form";
import { api } from "./run";
import { more, removal, withKeptHost } from "./saved";

test("a saved example opens as a draft after a restart and after its run was deleted", async ({ page, request, pageDir }) => {
  await withKeptHost(pageDir, async (kept) => {
    const run = await removal(page, kept.host, "example.png", 61, "the garden hose");
    await more(page, "Save as example…");
    const dialog = page.getByRole("dialog", { name: "Save as example" });
    await expect(dialog).toContainText("It runs nothing when opened");
    await dialog.locator("input").fill("Porch hose, wider mask");
    await expect(dialog).toContainText("22/80");
    await dialog.getByRole("button", { name: "Save example" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Saved as the example" })).toBeVisible();
    // The host stops; the run is deleted from the command line; the host starts again.
    const host = await kept.restartAfter((store) => {
      execFileSync(resolve(BINARY), ["cli", "store", "delete", "--store", store, run], { stdio: "pipe" });
    });
    expect((await api<{ runs: unknown[] }>(request, host, "/api/runs")).runs).toHaveLength(0);
    await openForm(page, host, "#/examples");
    const card = page.getByRole("article", { name: "Porch hose, wider mask" });
    await expect(card).toContainText("remove_prompt · 1 picture");
    await card.getByRole("button", { name: "Open ›" }).click();
    // A draft of the task, with the example's words and picture, saying where it came from.
    await expect(page).toHaveURL(/#\/k\/rascal\/remove_prompt$/);
    await expect(page.getByRole("note")).toContainText("From the example “Porch hose, wider mask”. Nothing has run.");
    await expect(page.locator("#field-prompt")).toHaveValue("the garden hose");
    await expect(page.getByRole("region", { name: "Plan" }).getByRole("button", { name: /^Run/ })).toBeEnabled();
    // It ran nothing: no run is going, and the store holds none.
    expect((await api<{ runs: unknown[] }>(request, host, "/api/runs?open=1")).runs).toHaveLength(0);
    expect((await api<{ runs: unknown[] }>(request, host, "/api/runs")).runs).toHaveLength(0);
  });
});

test("the replace-draft confirmation is on the card", async ({ page, host }) => {
  await removal(page, host, "replace.png", 62, "the porch hose");
  await more(page, "Save as example…");
  const dialog = page.getByRole("dialog", { name: "Save as example" });
  await dialog.locator("input").fill("Replace me");
  await dialog.getByRole("button", { name: "Save example" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved as the example" })).toBeVisible();
  // A draft of the same task, not run: words typed into its form.
  await page.goto(`${host.address}#/k/rascal/remove_prompt`);
  await page.locator("#field-prompt").fill("my own words");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("whizbang.drafts") ?? "")).toContain("my own words");
  await page.goto(`${host.address}#/examples`);
  const card = page.getByRole("article", { name: "Replace me" });
  await card.getByRole("button", { name: "Open ›" }).click();
  // The question is on the card itself, in view, and nothing has opened.
  const asking = card.getByRole("group", { name: "Replace me" });
  await expect(asking).toContainText("Replace it with this example?");
  await expect(asking).toBeInViewport();
  await expect(page).toHaveURL(/#\/examples$/);
  // Open my draft keeps the draft; the example then replaces it only on Replace draft.
  await asking.getByRole("button", { name: "Open my draft" }).click();
  await expect(page.locator("#field-prompt")).toHaveValue("my own words");
  await page.goto(`${host.address}#/examples`);
  await page.getByRole("article", { name: "Replace me" }).getByRole("button", { name: "Open ›" }).click();
  await page.getByRole("button", { name: "Replace draft" }).click();
  await expect(page).toHaveURL(/#\/k\/rascal\/remove_prompt$/);
  await expect(page.locator("#field-prompt")).toHaveValue("the porch hose");
});
