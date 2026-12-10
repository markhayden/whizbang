// What the run page's Chrome cases share (plan mU, task B3): Run pressed once a ready
// preparation has enabled it, past one refusal as stale; the run's id from the address; the
// run page's badge; and the host's answers about a run. Carried from ui/e2e/play.ts.
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, type Host } from "./fixtures";
import { runButton } from "./form";

/**
 * Run, once a ready preparation has enabled it; then the run's page. A start the host
 * refused as stale (a preparation it no longer holds) leaves the form saying so, and
 * preparing the call on screen again: Run is pressed once more when that has enabled it; a
 * second refusal fails the case. Any other refusal is named.
 */
export async function runWhenReady(page: Page): Promise<string> {
  const run = runButton(page);
  await expect(run).toBeEnabled();
  await run.click();
  const page_ = page.locator(".run-main");
  const refused = page.locator(".task-form__problem[role=alert]");
  await expect(page_.or(refused).first()).toBeVisible();
  if (!(await page_.isVisible()) && (await refused.filter({ hasText: "Nothing ran. The call is being prepared again" }).isVisible())) {
    await expect(run).toBeEnabled();
    await run.click();
  }
  if (!(await page_.isVisible())) await expect(page_, `the run's page, after: ${(await refused.allTextContents()).join(" ") || "nothing"}`).toBeVisible();
  await expect(page).toHaveURL(/#\/run\//);
  return runOf(page);
}

/** The run's id, from the address of its page. */
export function runOf(page: Page): string {
  const found = /#\/run\/([^/?]+)/.exec(page.url());
  if (!found?.[1]) throw new Error(`not a run's address: ${page.url()}`);
  return decodeURIComponent(found[1]);
}

/** The badge that says how the run stands: in its head while it runs, in its answer once it has ended. */
export function badge(page: Page) {
  return page.locator(".run-main .badge").first();
}

/** A step of the list, by its state and name. */
export function step(page: Page, state: "done" | "failed" | "running" | "waiting", name?: string) {
  const all = page.locator(`.run-steps [data-state="${state}"]`);
  return name ? all.filter({ has: page.locator(".run-steps__name", { hasText: new RegExp(`^${name}$`) }) }) : all;
}

/** A call of the API with the token, as a case checks what the host holds. */
export async function api<T>(request: APIRequestContext, host: Host, path: string): Promise<T> {
  const answer = await request.get(`${host.address}${path.replace(/^\//, "")}`, { headers: { Authorization: `Bearer ${host.token}` } });
  expect(answer.status(), path).toBe(200);
  return (await answer.json()) as T;
}

/** The bytes of an artifact, as the host serves them. */
export async function bytesOf(request: APIRequestContext, host: Host, id: string): Promise<Buffer> {
  const answer = await request.get(`${host.address}api/artifacts/${id}`, { headers: { Authorization: `Bearer ${host.token}` } });
  expect(answer.status(), id).toBe(200);
  return answer.body();
}

/** A run's record, as the record route answers it. */
export interface Recorded {
  outcome: string;
  arguments: Array<{ name: string; value: unknown }>;
  inputs: Array<{ port: string; type: string; id: string }>;
  outputs: Array<{ port: string; type: string; id: string }>;
  continued?: { run: string; step: string; case: string } | null;
}
