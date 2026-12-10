// Results the fixture host made (plan mU, task B4a; frames D1.1, D1.1b and D1.4b): a mask
// result in the mask view, drawn from its planes and the planes of the mask it was made from,
// with its area before and after as the record says them; and labels, which names the
// classes it does not know with the closest it does (task B0f).
import { expect, test, withHost } from "./fixtures";
import { openRun, ran, stored, viewButton } from "./results";

test("a mask result shows the mask view from its planes and its area before and after", async ({ page, request, host }) => {
  const image = await stored(request, host, "planes.png", 91, [96, 64]);
  const found = await ran(request, host, "segment", { image, query: "the cup" });
  expect(found.outcome).toBe("completed");
  const given = found.outputs.find((one) => one.type === "mask")!;
  const grown = await ran(request, host, "grow", { mask: given.id, px: 4, down_px: 2 });
  expect(grown.outcome).toBe("completed");
  const made = grown.outputs.find((one) => one.type === "mask")!;
  const planes: string[] = [];
  page.on("request", (asked) => {
    const plane = /\/api\/artifacts\/(sha256:[0-9a-f]{64})\/plane\/(core|blend|protect)$/.exec(new URL(asked.url()).pathname);
    if (plane) planes.push(`${plane[1] === made.id ? "made" : plane[1] === given.id ? "given" : "other"} ${plane[2]}`);
  });
  await openRun(page, host, grown.run);
  // It opens on Changes: the mask now over its picture, and what grow added against the mask before.
  await expect(viewButton(page, "Changes")).toHaveAttribute("aria-pressed", "true");
  const shown = page.locator(".viewer__stage .viewer__figure");
  await expect(shown.locator(".viewer__veil")).toHaveCount(1);
  await expect(shown.locator('[data-layer="edge"]')).toHaveCount(1);
  await expect(shown.locator('[data-layer="edge-before"]')).toHaveCount(1);
  await expect(shown.locator('[data-layer="added"]')).toHaveCount(1);
  await expect(shown.locator('[data-layer="taken"]')).toHaveCount(0);
  // Each layer is a mask image the page drew from the planes the host served.
  await expect(shown.locator(".viewer__veil")).toHaveAttribute("style", /mask-image: url\("blob:/);
  expect([...new Set(planes)].sort()).toEqual(["given blend", "given core", "given protect", "made blend", "made core", "made protect"]);
  // Its area before and after, as the record says them.
  const share = (value: number | null | undefined) => `${((value ?? 0) * 100).toFixed(1)}%`;
  await expect(page.locator(".answer__said")).toHaveText(`The mask grew from ${share(given.share)} to ${share(made.share)} of the picture: 4 px all round, and 2 px more below.`);
  const fact = (name: string) => page.locator(".run-side__line", { has: page.locator("dt", { hasText: new RegExp(`^${name}$`) }) }).locator("dd");
  await expect(fact("Covers")).toHaveText(`${share(made.share)} of the picture`);
  await expect(fact("Was")).toContainText(share(given.share));
  await expect(page.locator(".layer-key")).toContainText("Mask before");
  await expect(page.locator(".layer-key")).toContainText("Added by grow");
  // Turning the mask before off takes its outline away; Mask only is the mask alone.
  await page.locator(".layer-key").getByRole("button", { name: "Mask before" }).click();
  await expect(shown.locator('[data-layer="edge-before"]')).toHaveCount(0);
  await viewButton(page, "Mask only").click();
  await expect(page.locator(".viewer__only .viewer__white")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Save mask" })).toBeVisible();
});

test("labels names the classes it does not know with the closest ones", async ({ page, request, pageDir }) => {
  await withHost(pageDir, ["--fixed-class"], async (host) => {
    const image = await stored(request, host, "classes.png", 92, [64, 48]);
    const labelled = await ran(request, host, "labels", { image, classes: "skie\nsky" });
    expect(labelled.outcome, JSON.stringify(labelled)).toBe("completed");
    expect(labelled.labels?.unknown.map((one) => one.name)).toEqual(["skie"]);
    await openRun(page, host, labelled.run);
    const said = page.locator(".answer__said");
    await expect(said).toContainText("Not known to this labeller: skie: the closest it knows are sky, wall, floor.");
    const found = page.locator(".result-found");
    await expect(found.locator(".result-found__missing", { hasText: "skie" })).toContainText("not known · sky, wall, floor");
    // Each class it found is a row, the first shown; the others faint.
    const rows = found.locator(".result-found__row");
    await expect(rows).toHaveCount(labelled.outputs.filter((one) => one.type === "mask").length);
    await expect(rows.first()).toHaveAttribute("aria-pressed", "true");
    await expect(viewButton(page, "Masks")).toHaveAttribute("aria-pressed", "true");
    const first = labelled.labels!.known.find((one) => one.pixels > 0)!.name;
    await expect(page.getByRole("button", { name: `Save ${first} mask` })).toBeVisible();
    await expect(page.locator(".layer-key")).toContainText(`${first}, showing`);
  });
});
