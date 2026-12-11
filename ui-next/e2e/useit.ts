// What the cases of Use it › In your app share (plan mU, task B5b; frame 05b): the popover
// opened on the run's answer, its second side shown, and a form's code by its tab.
import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

/** Use it › In your app, on a run that has ended: the popover. */
export async function inYourApp(page: Page) {
  await page.locator(".answer").getByRole("button", { name: /^Use it/ }).click();
  const dialog = page.getByRole("dialog", { name: "Use it" });
  await dialog.getByRole("button", { name: "In your app" }).click();
  await expect(dialog.locator(".use-it__source")).not.toHaveText(/Writing the calls/);
  return dialog;
}

/** The code of one form, by its tab's name. */
export async function formText(page: Page, tab: string): Promise<string> {
  const dialog = page.getByRole("dialog", { name: "Use it" });
  await dialog.getByRole("tab", { name: tab }).click();
  await expect(dialog.getByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true");
  return (await dialog.locator(".use-it__source").textContent()) ?? "";
}
