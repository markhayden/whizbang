// Results the fixture host made (plan mU, task B4b; frames 06, D2.3 and D2.4): a check's
// verdict, what it checked with how sure the judge was, and its places on the picture it
// checked; and Remove and check's attempts, the kept one marked, with why they ended.
import { expect, test } from "./fixtures";
import { script } from "./models";
import { openRun, ran, stored, viewButton } from "./results";

test("a check shows its verdict, findings and places", async ({ page, request, host }) => {
  const candidate = await stored(request, host, "edit.png", 86, [96, 64]);
  const source = await stored(request, host, "source.png", 87, [96, 64]);
  // The judge fails what it is asked, citing a place: the middle half of the edit.
  await script(request, host, "fail,placed");
  try {
    const checked = await ran(request, host, "source-fidelity", { candidate, source, brief: "Keep the fence as it was." });
    expect(checked.outcome, JSON.stringify(checked)).toBe("completed");
    await openRun(page, host, checked.run);
  } finally {
    await script(request, host, "reset");
  }
  await expect(page.locator(".answer .badge")).toHaveText("FAILED");
  await expect(page.locator(".answer__said")).toContainText("The check failed: ");
  // What was checked: each question with the judge's answer and how sure, one failed.
  const marks = page.locator(".result-checked .findings__mark");
  expect(await marks.count()).toBeGreaterThan(0);
  await expect(page.locator(".result-checked .findings__mark", { hasText: "FAILED" }).first()).toBeVisible();
  // It opens on the picture checked, its place numbered over the middle half; the original is a view of its own.
  await expect(viewButton(page, "Checked")).toHaveAttribute("aria-pressed", "true");
  const place = page.locator(".viewer__stage .check-place");
  await expect(place).toHaveCount(1);
  await expect(place).toHaveAttribute("style", /left: 25%; top: 25%; width: 50%; height: 50%/);
  await expect(place.locator(".spot-number")).toHaveText("1");
  await expect(viewButton(page, "Original")).toBeVisible();
});

test("remove and check shows its attempts and why they ended", async ({ page, request, host }) => {
  const image = await stored(request, host, "loop.png", 88, [96, 64]);
  // The judge fails every check: the loop tries again, then stops, keeping one attempt.
  await script(request, host, "fail");
  let run = "";
  try {
    const looped = await ran(request, host, "remove_checked", { image, prompt: "the hose", attempts: 2 });
    expect(looped.outcome, JSON.stringify(looped)).toBe("completed");
    run = looped.run;
  } finally {
    await script(request, host, "reset");
  }
  await openRun(page, host, run);
  await expect(page.locator(".answer .badge")).toHaveText("FAILED");
  await expect(page.locator(".answer__said")).toHaveText("Tried to remove the hose; the check still found a problem.");
  const fact = (name: string) => page.locator(".run-side__line", { has: page.locator("dt", { hasText: new RegExp(`^${name}$`) }) }).locator("dd");
  await expect(fact("Checked")).toHaveText("yes · failed");
  await expect(fact("Attempts")).toHaveText("2 of 2 · stopped");
  // Each attempt with its verdict, the kept one marked.
  const titles = page.locator(".attempts .attempts__title");
  // Both attempts ran, each with what came of it, then why they ended, in the record's word's words.
  await expect(titles).toHaveText([/^Attempt 1/, /^Attempt 2/, "Why it ended"]);
  await expect(page.locator(".attempts__title", { hasText: "· kept" })).toHaveCount(1);
  await expect(page.locator(".attempts .attempts__said").first()).toHaveText(/^failed · repainted [\d.]+% · \$0\.042$/);
  await expect(page.locator(".attempts .attempts__said").last()).toHaveText(/^(that was the last attempt the plan allowed|a retry would paint the same mask again|a wider mask was already tried)$/);
  // The attempts that painted, side by side, the kept one marked.
  await viewButton(page, "Attempts").click();
  await expect(page.locator(".attempt-pane__one--kept .viewer__img")).toHaveCount(1);
  await expect(page.locator(".attempt-pane__one--kept .attempt-pane__label")).toHaveText(/· kept$/);
});
