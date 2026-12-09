// Home's kits and pictures in Chrome (plan mU, task B6; frame D3.1). A kit the interface has
// never heard of shows wherever kits do (SPEC.md section 1: a new kit needs no change to a
// door): every assertion of ui/e2e/home.spec.ts's case "a third kit of fake actions shows on
// home, in the switcher and in search" (retired in scripts/e2e-retired/b6.tsv), where the
// task opens from its kit's page, whose card is headed by its title. And the library lists a
// store filled from the command line, with each picture's runs and its first use: Home's half
// of the old case "home lists the pictures of a store filled from the command line", which is
// retired once the task that makes a field's library (B2b) holds the other half.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { BINARY, expect, startHost, stopHost, test, withHost } from "./fixtures";
import { picture } from "./png";

/** The host's state once it has answered: "ready", not the "not connected" a refusal shows. */
const READY = /(?<!not )ready/;

test("a third kit shows on Home, the switcher and search", async ({ page, pageDir }) => {
  await withHost(pageDir, ["--third-kit"], async (host) => {
    await page.goto(host.opening);
    await expect(page.getByRole("status")).toContainText(READY);
    const panel = page.getByRole("region", { name: "Tinker" });
    await expect(panel).toContainText("Echo a picture");
    await expect(panel.getByRole("link", { name: /Echo a picture/ })).toHaveAttribute("href", "#/k/tinker/echo_picture");
    await panel.getByRole("link", { name: "All of Tinker ›" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Tinker" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Echo a picture" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Start › Echo a picture" })).toHaveAttribute("href", "#/k/tinker/echo_picture");
    // The kit chip's menu lists it; Escape shuts the menu and gives the focus back to the chip.
    const chip = page.locator(".where__kit");
    await chip.click();
    await expect(page.getByRole("menu", { name: "Kits" }).getByRole("menuitem", { name: /Tinker/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu", { name: "Kits" })).toHaveCount(0);
    await expect(chip).toBeFocused();
    // Search finds its task.
    await page.goto(`${host.address}#/`);
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByLabel("Search tools, tasks, examples and pictures").fill("Echo");
    await expect(page.getByRole("option", { name: /Echo a picture/ })).toBeVisible();
  });
});

test("lists the pictures of a store filled from the command line, with their first use", async ({ page, pageDir }) => {
  const store = mkdtempSync(join(tmpdir(), "whizbang-e2e-door-"));
  const binary = resolve(BINARY);
  const files = mkdtempSync(join(tmpdir(), "whizbang-e2e-files-"));
  try {
    const cli = (...words: string[]) => execFileSync(binary, ["cli", ...words], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const identity = (said: string) => /sha256:[0-9a-f]{64}/.exec(said)?.[0] ?? "";
    writeFileSync(join(files, "ran.png"), picture(81));
    writeFileSync(join(files, "kept.png"), picture(82));
    const ran = identity(cli("store", "import", "--picture", join(files, "ran.png"), "--store", store, "--create"));
    const kept = identity(cli("store", "import", "--picture", join(files, "kept.png"), "--store", store));
    expect(ran).not.toBe("");
    expect(kept).not.toBe("");
    cli("spend", "reset", "--allowance", "10", "--store", store);
    const under = ["--config", `${store}.fixture.toml`, "--env-file", `${store}.fixture.env`, "--models-dir", `${store}.fixture.models`];
    cli("rascal", "remove-prompt", "--image", ran, "--prompt", "the hose", "--store", store, ...under);
    const { host, child } = await startHost(store, pageDir);
    try {
      await page.goto(host.opening);
      await expect(page.getByRole("status")).toContainText(READY);
      const tiles = page.locator(".home__pictures .home__tile");
      await expect(tiles).toHaveCount(2);
      // No name a person gave: each is shown by its identity, with its runs or its import.
      const taken = page.locator(`.home__tile[data-picture="${ran}"]`);
      await expect(taken.locator(".home__tile-line")).toHaveText("1 run");
      await expect(page.locator(`.home__tile[data-picture="${kept}"] .home__tile-line`)).toHaveText("imported · not run yet");
      await expect(page.getByRole("tab", { name: /Inputs of runs/ })).toContainText("1");
      // Its card: no name, first used, and the run that took it.
      await taken.locator(".home__pick").click();
      const card = page.getByRole("region", { name: /Start a task with sha256:/ });
      await expect(card).toContainText("No name given");
      await expect(card).toContainText("First used");
      await expect(card).toContainText("INPUT OF 1 RUN");
      await expect(card.locator(".picked__run")).toContainText("Remove what you name");
    } finally {
      await stopHost(child);
    }
  } finally {
    rmSync(store, { recursive: true, force: true });
    rmSync(files, { recursive: true, force: true });
  }
});
