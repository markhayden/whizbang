// The command line of a check sent from a removal (plan mU, task B5b; frame 05b): every
// assertion of ui/e2e/command.spec.ts's case "the command of a check sent from a removal
// carries its whole job" (retired in scripts/e2e-retired/b5b.tsv, whose header names where
// the new design differs), read from Use it › In your app's command line.
import { expect, test } from "./fixtures";
import { give, openForm } from "./form";
import { badge, runWhenReady } from "./run";
import { formText, inYourApp } from "./useit";

test("a check sent from a removal carries its whole job", async ({ page, host }) => {
  await openForm(page, host, "#/k/rascal/remove_checked");
  await give(page, "image", "job.png", 52);
  await page.locator("#field-prompt").fill("the hose reel");
  await runWhenReady(page);
  await expect(badge(page)).toHaveText(/^(HELD|FAILED)$/);
  await page.locator(".answer").getByRole("button", { name: /^Use it/ }).click();
  await page.getByRole("dialog", { name: "Use it" }).locator(".use-it__row", { has: page.locator(".use-it__title", { hasText: /^Check an edit$/ }) }).click();
  await runWhenReady(page);
  await expect(badge(page)).toHaveText(/^(HELD|FAILED|NOT SURE)$/);
  await inYourApp(page);
  const text = await formText(page, "Command line");
  // The check's own line: the removal's comes before it, as the call its job came from.
  const lines = text.split("\n");
  const check = lines.find((line) => line.startsWith("whizbang squint check source-fidelity"));
  expect(check, text).toBeDefined();
  expect(lines.findIndex((line) => line.startsWith("whizbang rascal remove-checked"))).toBeLessThan(lines.indexOf(check!));
  expect(check).toContain("--job-json");
  for (const requirement of ["RQ1", "RQ2", "RQ3", "the hose reel"]) expect(check).toContain(requirement);
  // Two pictures, each an identity: written out, or the variable the form sets to the one
  // the run was given (a file you give).
  const images = [...check!.matchAll(/--image=(sha256:[0-9a-f]{64}|"\$([A-Z][A-Z0-9_]*)")(?=\s|$)/g)].map((found) => {
    if (!found[2]) return found[1]!;
    const set = new RegExp(`^${found[2]}=(sha256:[0-9a-f]{64})$`, "m").exec(text);
    expect(set, `${found[2]} is set: ${text}`).not.toBeNull();
    return set![1]!;
  });
  expect(images).toHaveLength(2);
  expect(check!.match(/--image=/g)).toHaveLength(2);
  expect(new Set(images).size).toBe(2);
});
