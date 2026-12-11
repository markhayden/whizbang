// A tool's or task's page (plan mU, task B9b; frame D3b.2; O1 X1, O1-11, O1-43, P-F; SPEC.md
// section 8: "the playground shows the same page"): the record the binary embeds, read as a
// person's page, with its examples' pictures fetched and decoded, and the developer's file kept
// behind "The full record". A task's form links to its page (plan mU, task P1).
import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";
import { openForm } from "./form";

async function decoded(images: Locator): Promise<number> {
  const count = await images.count();
  for (let at = 0; at < count; at += 1) await expect.poll(() => images.nth(at).evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  return count;
}

test("a task's page reads as a person's page, not the developer file", async ({ page, host }) => {
  // From the kit's page, where a recipe names the tasks and tools it uses.
  await openForm(page, host, "#/k/rascal");
  await page.locator(".recipe__tool", { hasText: /^remove_prompt$/ }).first().click();
  await expect(page).toHaveURL(/#\/record\/remove_prompt$/);
  const main = page.locator(".tool-page");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Remove what you name");
  await expect(main.getByRole("region", { name: "USE IT" })).toContainText("To remove a thing you can name in words");
  await expect(main.getByRole("region", { name: "DON'T" })).toContainText("When you know where the thing is");
  await expect(main.getByRole("region", { name: "Two balls" })).toContainText("What to look for: every instance");
  expect(await decoded(main.locator(".tool-page__picture img"))).toBeGreaterThan(3);
  await expect(main.getByRole("region", { name: "LIMITS" }).locator("li").first()).toBeVisible();
  // None of the developer's file shows until asked for: no sources, commands or headings of it.
  const words = await main.innerText();
  for (const developer of ["SPEC.md", "crates/", "Rung 2 results", "Mark and history", "--store", "```"]) expect(words, developer).not.toContain(developer);
  await page.getByRole("button", { name: "The full record" }).click();
  await expect(main.locator(".tool-page__full")).toContainText("## Mark and history");
  // A tool's page: its family, its mark, what it takes and gives, and how well it works.
  await page.goto(`${host.address}#/record/change_map`);
  await expect(main.locator(".tool-page__place")).toHaveText("TOOLS · MEASURING");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("UNVERIFIED");
  await expect(main.getByRole("region", { name: "A box made grey" })).toContainText("A BLIND SPOT");
  await expect(main.getByRole("region", { name: "TAKES AND GIVES" })).toContainText("against");
  await expect(main.getByRole("region", { name: "HOW WELL IT WORKS" })).toContainText("0.77");
  await expect(page.getByRole("link", { name: "Try it on your pictures" })).toHaveAttribute("href", "#/k/tools/change_map");
});

test("a task's form links to its record, and a tool's form to the tool's", async ({ page, host }) => {
  await openForm(page, host, "#/k/rascal/remove_prompt");
  await page.getByRole("link", { name: "Read this task's record" }).click();
  await expect(page).toHaveURL(/#\/record\/remove_prompt$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Remove what you name");
  await page.goto(`${host.address}#/k/tools/change_map`);
  await expect(page.getByRole("link", { name: "Read this tool's record" })).toHaveAttribute("href", "#/record/change_map");
});
