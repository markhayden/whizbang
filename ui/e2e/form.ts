// What the task form's Chrome cases share (plan mU, task B2a): opening a task's form once
// the host has answered, giving a field a picture, and the Run button of the run dock.
import type { Page } from "@playwright/test";
import { expect, type Host } from "./fixtures";
import { picture } from "./png";

const READY = /(?<!not )ready/;

export async function openForm(page: Page, host: Host, route: string): Promise<void> {
  await page.goto(host.opening);
  await expect(page.getByRole("status")).toContainText(READY);
  await page.goto(`${host.address}${route}`);
}

/** A picture of this seed for a field's file input, kept flat when asked, and its upload answered. */
export async function give(page: Page, field: string, name: string, seed: number, size?: [number, number]): Promise<void> {
  const answered = page.waitForResponse((response) => response.url().includes("/api/pictures") && response.request().method() === "POST");
  await page.locator(`input[type=file]#field-${field}`).setInputFiles({ name, mimeType: "image/png", buffer: size ? picture(seed, size[0], size[1]) : picture(seed) });
  // A picture twice as wide as tall is asked about before it is sent (task B2b): kept flat.
  if (size && size[0] === size[1] * 2) await page.getByRole("button", { name: "A flat picture" }).click();
  expect((await answered).status(), field).toBe(201);
}

/** The run dock's Run: the plain one, or the cost review's "Run · up to …". */
export function runButton(page: Page) {
  return page.getByRole("region", { name: "Plan" }).getByRole("button", { name: /^Run/ });
}
