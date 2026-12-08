// The page reached with its token, and nothing loaded from anywhere but the host: the old
// tree's cases of ui/e2e/home.spec.ts, each with every assertion it made, on the new page
// (plan mU, task B1b, item 9; retired in scripts/e2e-retired/b1b.tsv).
import { expect, test } from "./fixtures";

/** The host's state once it has answered: "ready", not the "not connected" a refusal shows. */
const READY = /(?<!not )ready/;

test("the page loads with the token, removes it from the address and shows the shell", async ({ page, host }) => {
  const hello = page.waitForResponse((response) => response.url() === `${host.address}api/hello`);
  await page.goto(host.opening);
  expect((await hello).status()).toBe(200);
  await expect(page.getByRole("banner")).toContainText("whizbang");
  await expect(page.getByRole("status")).toContainText(READY);
  expect(page.url()).toBe(`${host.address}#/`);
  expect(page.url()).not.toContain(host.token);
  // The token is kept for this tab: a reload of the same tab, without it in the address,
  // still works; another tab is not given it.
  await page.reload();
  await expect(page.getByRole("status")).toContainText(READY);
  await expect(page.getByRole("alert")).toHaveCount(0);
  const other = await page.context().newPage();
  await other.goto(host.address);
  await expect(other.getByRole("alert")).toContainText("Run whizbang play again");
  await other.close();
});

test("the page loads nothing from any origin but its host", async ({ page, host }) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  const response = await page.goto(host.opening);
  expect(response?.headers()["content-security-policy"]).toContain("default-src 'self'");
  await expect(page.getByRole("status")).toContainText(READY);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const fonts = await page.evaluate(() => [...document.fonts].filter((font) => font.status === "loaded").map((font) => font.family));
  expect(fonts.join(" ")).toContain("Inter");
  expect(asked.length).toBeGreaterThan(2);
  const elsewhere = asked.filter((url) => !url.startsWith(`${host.origin}/`) && !url.startsWith("data:") && !url.startsWith("blob:"));
  expect(elsewhere).toEqual([]);
});
