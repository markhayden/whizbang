// What the Chrome cases of Models share (plan mU, task B8): the fixture host's script, a call
// of the API with the token, and Models opened once the host has answered.
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, type Host } from "./fixtures";

const READY = /(?<!not )ready/;

/** Sets the fixture's script (`hold`, `release`, `hold-install`, `touch-config`, …). */
export async function script(request: APIRequestContext, host: Host, words: string): Promise<void> {
  const answer = await request.get(`${host.address}api/hello`, { headers: { Authorization: `Bearer ${host.token}`, "x-fixture-script": words } });
  expect(answer.status(), `the fixture took the script ${words}`).toBe(200);
}

/** A call of the API with the token, from the page's origin. */
export async function call(request: APIRequestContext, host: Host, method: "GET" | "POST" | "DELETE", path: string, data?: unknown) {
  return request.fetch(`${host.address}${path.replace(/^\//, "")}`, {
    method,
    headers: { Authorization: `Bearer ${host.token}`, Origin: host.origin, ...(data === undefined ? {} : { "Content-Type": "application/json" }) },
    data: data === undefined ? undefined : JSON.stringify(data),
  });
}

export async function openModels(page: Page, host: Host, route = "#/models"): Promise<void> {
  await page.goto(host.opening);
  await expect(page.getByRole("status")).toContainText(READY);
  await page.goto(`${host.address}${route}`);
  await expect(page.getByRole("heading", { level: 1, name: "Models" })).toBeVisible();
}

/** A row of Models, by the name it shows. */
export function row(page: Page, name: string) {
  return page.locator(".models-panel .model-row", { has: page.locator(".model-row__name", { hasText: new RegExp(`^${name}$`) }) });
}

/** A row of Where pictures go, by the name it shows, or by its address. */
export function recipient(page: Page, name: string) {
  const exact = new RegExp(`^${name.replace(/[.]/g, "\\.")}$`);
  return page.locator(".recipients tbody tr", { has: page.locator("th, .recipients__whole", { hasText: exact }) });
}
