// Not connected (plan mU, task B1c; D4.07): a page without the host's key, or with the key of
// an earlier start, says so and says the way back, and acts on nothing in its address. Every
// assertion of ui/e2e/home.spec.ts's case "a request from the page without the token is
// refused and the page says to run whizbang play again", on the new page (retired in
// scripts/e2e-retired/b1c.tsv): where the old page said "Run whizbang play again", the new
// one shows the command to run, visibly, and the host's own sentence under Details.
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** What a person sees: the page isn't connected, and the command that starts whizbang play again. */
async function saysToRunPlayAgain(page: Page): Promise<void> {
  const alert = page.getByRole("alert");
  await expect(alert.getByRole("heading", { name: "This page isn't connected to whizbang" })).toBeVisible();
  await expect(alert).toContainText("start it again");
  const command = alert.locator("code");
  await expect(command).toBeVisible();
  await expect(command).toHaveText("whizbang play");
  // Nothing on the page tries again: trying again can't fix it.
  await expect(page.getByRole("button", { name: /try/i })).toHaveCount(0);
}

test("a request without the token shows Not connected and says to run play again", async ({ page, host, otherOrigin }) => {
  const refused = page.waitForResponse((response) => response.url() === `${host.address}api/hello`);
  await page.goto(host.address);
  expect((await refused).status()).toBe(401);
  await saysToRunPlayAgain(page);
  // The host's own words, under Details, say the same: shown when asked for.
  const sentence = page.getByText("Run whizbang play again, which opens the page with a new one.");
  await expect(sentence).toBeHidden();
  await page.getByRole("button", { name: "Details" }).click();
  await expect(sentence).toBeVisible();
  // A token of an earlier launch is refused the same way.
  const stale = page.waitForResponse((response) => response.url() === `${host.address}api/hello`);
  await page.goto(`${host.address}#k=${"0".repeat(64)}`);
  await page.reload();
  expect((await stale).status()).toBe(401);
  await saysToRunPlayAgain(page);
  // Another page may send Chrome to the page (a top-level navigation is let through to the
  // static files), at an address it makes: the page opens, acts on nothing in it, and asks
  // for nothing but hello.
  await page.goto(otherOrigin.address);
  const changes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") changes.push(`${request.method()} ${request.url()}`);
  });
  const arrived = page.waitForResponse((response) => response.url() === `${host.address}api/hello`);
  await page.evaluate((to) => {
    window.location.href = to;
  }, `${host.address}#/k/rascal/remove_checked?start=1`);
  expect((await arrived).status()).toBe(401);
  await saysToRunPlayAgain(page);
  expect(changes).toEqual([]);
});
