// What the result cases share (plan mU, task B4a): a picture stored, a call prepared and
// started through the API and followed to its end, and its page opened, so each case sees
// a result the fixture host made, from the artifacts it made.
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, type Host } from "./fixtures";
import { call } from "./models";
import { picture } from "./png";

/** A picture of this seed and size, stored as the page's upload stores one: its identity. */
export async function stored(request: APIRequestContext, host: Host, name: string, seed: number, size: [number, number] = [64, 64], projection: "flat" | "equirectangular" = "flat"): Promise<string> {
  const sent = await request.post(`${host.address}api/pictures?name=${encodeURIComponent(name)}&projection=${projection}`, {
    headers: { Authorization: `Bearer ${host.token}`, Origin: host.origin, "Content-Type": "image/png" },
    data: picture(seed, size[0], size[1]),
  });
  expect(sent.status(), name).toBe(201);
  return ((await sent.json()) as { id: string }).id;
}

/** A run's record, as far as these cases read it. */
export interface Ended {
  run: string;
  outcome: string;
  inputs: Array<{ port: string; type: string; id: string; share?: number | null }>;
  outputs: Array<{ port: string; type: string; id: string; share?: number | null; on?: string | null }>;
  labels?: { known: Array<{ name: string; pixels: number; score?: number | null }>; unknown: Array<{ name: string; closest: string[] }> } | null;
}

let made = 0;

/** A call prepared, started and followed to its end: its record. */
export async function ran(request: APIRequestContext, host: Host, action: string, args: Record<string, unknown>): Promise<Ended> {
  const prepared = (await (await call(request, host, "POST", "api/prepare", { action, arguments: args })).json()) as { ready: boolean; handle: string; missing?: unknown };
  expect(prepared.ready, `${action} is ready: ${JSON.stringify(prepared.missing ?? null)}`).toBe(true);
  made += 1;
  const started = await call(request, host, "POST", "api/runs", { action, arguments: args, handle: prepared.handle, request_id: `e2e-b4a-${Date.now()}-${made}` });
  expect(started.status(), action).toBe(201);
  const run = ((await started.json()) as { run: string }).run;
  await expect.poll(async () => ((await (await call(request, host, "GET", `api/runs/${run}?after=0`)).json()) as { state: string }).state).toBe("ended");
  return (await (await call(request, host, "GET", `api/runs/${run}/record`)).json()) as Ended;
}

/** A run's page, once the host has answered the page. */
export async function openRun(page: Page, host: Host, run: string): Promise<void> {
  await page.goto(host.opening);
  await expect(page.getByRole("status")).toContainText(/(?<!not )ready/);
  await page.goto(`${host.address}#/run/${run}`);
  await expect(page.locator(".run-main .answer, .run-main .callout").first()).toBeVisible();
}

/** The viewer's switch, and one of its views by name. */
export function viewButton(page: Page, name: string | RegExp) {
  return page.getByRole("group", { name: "View" }).getByRole("button", { name });
}

/** The figures the viewer draws, and the stage they are in. */
export function figures(page: Page) {
  return page.locator(".viewer__stage .viewer__figure");
}
