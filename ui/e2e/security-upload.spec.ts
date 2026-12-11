// An upload over the pixel limit (plan mU, task B2b; frame D6.2, 2): the page refuses it
// before it is sent, naming the limit, and the host, sent it anyway, refuses it 413 naming
// the limit in pixels. Every assertion of ui/e2e/security.spec.ts's case "an upload of a
// picture over the pixel limit is refused, naming the limit" (retired in
// scripts/e2e-retired/b2b.tsv), and the page's half the new form adds.
import { expect, test } from "./fixtures";
import { openForm } from "./form";
import { largePng } from "./png";

test("an upload over the pixel limit is refused naming the limit", async ({ page, host }) => {
  await openForm(page, host, "#/k/rascal/remove_prompt");
  const large = largePng();
  let sent = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/pictures") sent += 1;
  });
  await page.locator("input[type=file]#field-image").setInputFiles({ name: "large.png", mimeType: "image/png", buffer: large });
  await expect(page.locator(".task-field[data-field=image] [role=alert]")).toHaveText(/^large\.png is 10000 × 10000, 100 million pixels\. The most whizbang takes is 50 million\./);
  expect(sent).toBe(0);
  // The host's own limit, for a page that sends it anyway.
  const outcome = await page.evaluate(
    async ({ picture, token }) => {
      const bytes = Uint8Array.from(atob(picture), (c) => c.charCodeAt(0));
      const response = await fetch("/api/pictures?name=large.png", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/png" }, body: bytes });
      return { status: response.status, body: (await response.json()) as { error?: string } };
    },
    { picture: large.toString("base64"), token: host.token },
  );
  expect(outcome.status).toBe(413);
  expect(outcome.body.error).toContain("50000000");
});
