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
  // The judge holds the first attempt: of the three asked, the other two never run, and the
  // page says why (one attempt, so the case makes the fewest runs a loop can).
  await script(request, host, "pass");
  let run = "";
  try {
    const looped = await ran(request, host, "remove_checked", { image, prompt: "the hose", attempts: 3 });
    expect(looped.outcome, JSON.stringify(looped)).toBe("completed");
    run = looped.run;
  } finally {
    await script(request, host, "reset");
  }
  await openRun(page, host, run);
  await expect(page.locator(".answer .badge")).toHaveText("HELD");
  await expect(page.locator(".answer__said")).toHaveText("Removed the hose, and the check held.");
  const fact = (name: string) => page.locator(".run-side__line", { has: page.locator("dt", { hasText: new RegExp(`^${name}$`) }) }).locator("dd");
  await expect(fact("Checked")).toHaveText("yes · held");
  await expect(fact("Attempts")).toHaveText("1 of 3 · enough");
  await expect(page.locator(".attempts .attempts__count")).toHaveText("1 of 3");
  // The attempt that ran, kept, with its verdict, share repainted and cost; then those not run and why.
  await expect(page.locator(".attempts .attempts__title")).toHaveText(["Attempt 1 · kept", "Attempts 2 and 3"]);
  await expect(page.locator(".attempts .attempts__said")).toHaveText([/^held · repainted [\d.]+% · \$0\.042$/, "not run: the check held, so there's nothing to try again for"]);
});
