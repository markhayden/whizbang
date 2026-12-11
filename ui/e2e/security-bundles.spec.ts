// A bundle is untrusted input (plan mU, task B9a; frames D3.6, D3.9): its words, and a file's
// name, show as text on the Bundles page, in a dropped file's preview and in a chain step's
// draft, never as markup. Carried from ui/e2e/security.spec.ts, "a bundle holding markup in
// its words shows them as text".
import { expect, test } from "./fixtures";
import { openForm } from "./form";
import { pictureVia, runVia, writtenVia } from "./bundled";

test("bundle words with markup show as text", async ({ page, request, host }) => {
  const hostile = `<img src=x onerror="document.title='ran'">`;
  // A removal whose words are markup, then `protect` on what it made. Not a check: the
  // loop's job refuses a phrase that holds `<` or `>` (plan mE, task L2).
  const image = await pictureVia(request, host, 91);
  const removal = await runVia(request, host, "remove_prompt", { image, prompt: hostile });
  const record = await (await request.get(`${host.address}api/runs/${removal}/record`, { headers: { Authorization: `Bearer ${host.token}` } })).json();
  const target = (record.send_to as Array<{ task: string; values: Record<string, unknown> }>).find((one) => one.task === "protect")!;
  const second = await runVia(request, host, "protect", { ...target.values });
  const bytes = await writtenVia(request, host, [removal, second]);
  // Dropped under a name that is markup: its preview shows the name as text, and sends nothing.
  await openForm(page, host, "#/bundles");
  const uploads: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "POST" && sent.url().endsWith("/api/bundles")) uploads.push(sent.url());
  });
  await page.locator(".drop input[type=file]").setInputFiles({ name: `${hostile}.whizbang-bundle`, mimeType: "application/octet-stream", buffer: bytes });
  const preview = page.locator(".bundles-card--preview");
  await expect(preview.locator(".bundles-card__title")).toHaveText(`${hostile}.whizbang-bundle`);
  await expect(preview).toContainText(/2 · protect · takes \d earlier outputs?/);
  expect(uploads).toEqual([]);
  // Imported, the chain's first step shows the bundle's words as the draft's, as text.
  await preview.getByRole("button", { name: "Import" }).click();
  await expect(page).toHaveURL(/#\/bundles\/sha256:[0-9a-f]{64}$/);
  await expect(page.locator(".bundles-card--shown")).toContainText("A chain of 2 steps");
  await page.locator(".bundles-card--shown").getByRole("button", { name: "Replay a step at a time" }).click();
  await expect(page.locator(".chain-input[data-field=prompt] .chain-input__value")).toHaveText(hostile);
  // And in its task's form, as the field's value.
  await page.getByRole("button", { name: "Change in the form…" }).click();
  await expect(page.locator("#field-prompt")).toHaveValue(hostile);
  expect(await page.locator("img[onerror]").count()).toBe(0);
  expect(await page.title()).not.toBe("ran");
});
