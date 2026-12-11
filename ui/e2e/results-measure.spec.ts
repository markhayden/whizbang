// Results the fixture host made (plan mU, task B4b; frames 07b, D1.6, D1.7 and D1.8): a
// measure's one chart from its series, with its worst spots; change_map's two pictures, its
// map and its evidence with its legend; a band drawn from its band profile and a cut's two
// strips from its plan; and ramp's tone step from its mask, which profile's mask has not.
import type { APIRequestContext } from "@playwright/test";
import { expect, test, type Host } from "./fixtures";
import { openRun, ran, stored, viewButton } from "./results";

/**
 * A panorama cut at its seam, a line down the canvas, fan's band and profile's mask: each
 * run's record. Made once a host, and shared by the cases that read it, so the tier's time
 * goes to what each case looks at (five runs, not fifteen).
 */
const seams = new Map<string, ReturnType<typeof cutAndBand>>();
function seam(request: APIRequestContext, host: Host, seed: number) {
  if (!seams.has(host.address)) seams.set(host.address, cutAndBand(request, host, seed));
  return seams.get(host.address)!;
}

async function cutAndBand(request: APIRequestContext, host: Host, seed: number) {
  const panorama = await stored(request, host, `pano-${seed}.png`, seed, [256, 128], "equirectangular");
  const cut = await ran(request, host, "cut", { image: panorama, strip: 0.25 });
  const canvas = cut.outputs.find((one) => one.type === "image")!.id;
  const line = await ran(request, host, "line", { image: canvas, column: 64, width_px: 2 });
  const fan = await ran(request, host, "fan", { image: canvas, line: line.outputs[0]!.id });
  const band = fan.outputs.find((one) => one.type === "band_profile")!.id;
  const profile = await ran(request, host, "profile", { band });
  const mask = profile.outputs.find((one) => one.type === "mask")!.id;
  return { panorama, cut, canvas, fan, band, profile, mask };
}

test("a measure shows one chart from its series and its worst spots", async ({ page, request, host }) => {
  const made = await seam(request, host, 81);
  const measure = await ran(request, host, "measure", { after: made.canvas, mask: made.mask });
  expect(measure.outcome, JSON.stringify(measure)).toBe("completed");
  const series = measure.outputs.filter((one) => one.type === "series");
  expect(series.length).toBeGreaterThan(1);
  const asked: string[] = [];
  page.on("request", (sent) => {
    const data = /\/api\/artifacts\/(sha256:[0-9a-f]{64})\/data$/.exec(new URL(sent.url()).pathname);
    if (data) asked.push(data[1]!);
  });
  await openRun(page, host, measure.run);
  await expect(page.locator(".answer .badge")).toHaveText("MEASURED");
  await expect(viewButton(page, "Measured")).toHaveAttribute("aria-pressed", "true");
  // One chart, a line a series, each read from the host's data.
  const chart = page.locator(".viewer__stage svg.chart");
  await expect(chart).toHaveCount(1);
  await expect(chart.locator(".chart__line")).toHaveCount(series.length);
  expect([...new Set(asked)].sort()).toEqual(series.map((one) => one.id).sort());
  // The legend is its filter: a series turned off leaves the chart.
  const legend = page.locator(".result-legend .legend__row");
  await expect(legend).toHaveCount(series.length);
  await legend.first().locator("input").uncheck();
  await expect(chart.locator(".chart__line")).toHaveCount(series.length - 1);
  await legend.first().locator("input").check();
  // Its worst spots: numbered alike on the chart, beside the picture and in the list; the sentence says the first.
  const spots = page.locator(".result-spots__one");
  const count = await spots.count();
  await expect(chart.locator(".chart__spot")).toHaveCount(count);
  await expect(page.locator(".chart-marks .spot-number")).toHaveCount(count);
  if (count > 0) await expect(page.locator(".answer__said")).toContainText(`the worst is`);
  else await expect(page.locator(".answer__said")).toContainText("no row is past its usual");
});

test("change_map shows frame, against, the map and its legend", async ({ page, request, host }) => {
  const frame = await stored(request, host, "frame.png", 82, [96, 64]);
  const against = await stored(request, host, "against.png", 83, [96, 64]);
  const mapped = await ran(request, host, "change_map", { frame, against });
  expect(mapped.outcome).toBe("completed");
  const map = mapped.outputs.find((one) => one.type === "image")!.id;
  const asked = new Set<string>();
  page.on("request", (sent) => void asked.add(new URL(sent.url()).pathname));
  await openRun(page, host, mapped.run);
  await expect(page.locator(".answer .badge")).toHaveText("MEASURED");
  await expect(page.locator(".answer__said")).toContainText("changed in structure");
  // No Swipe on a map: each picture is a view of its own, the map first.
  const views = page.getByRole("group", { name: "View" }).getByRole("button");
  await expect(views).toHaveText(["Map", "Evidence", "Frame", "Against"]);
  const shown = async (name: string, path: string) => {
    await viewButton(page, name).click();
    await expect(page.locator(".viewer__stage .viewer__img")).toHaveAttribute("alt", name);
    await expect(page.locator(".viewer__stage .viewer__img")).toHaveAttribute("src", /^blob:/);
    await expect.poll(() => [...asked]).toContain(path);
  };
  await shown("Map", `/api/artifacts/${map}`);
  await shown("Frame", `/api/artifacts/${frame}`);
  await shown("Against", `/api/artifacts/${against}`);
  await shown("Evidence", `/api/runs/${mapped.run}/diagnostics/change_map-evidence.png`);
  await expect(page.locator(".viewer__legend")).toContainText("Red: the pixels counted in changed_fraction");
  await expect(page.locator(".run-side__line", { hasText: "Blind spot" })).toContainText("change of colour alone");
  await expect(page.getByRole("button", { name: "Save map" })).toBeVisible();
});

test("a band and a plan are drawn from the host's data", async ({ page, request, host }) => {
  const made = await seam(request, host, 84);
  const band = (await (await request.get(`${host.address}api/artifacts/${made.band}/data`, { headers: { Authorization: `Bearer ${host.token}`, Origin: host.origin } })).json()) as { column: number; half: number[]; thin: number };
  await openRun(page, host, made.fan.run);
  await expect(page.locator(".answer .badge")).toHaveText("MEASURED");
  await expect(viewButton(page, "Band")).toHaveAttribute("aria-pressed", "true");
  // The band's outline: each row's column less its half-width, down the left, and back up the right.
  const points = (await page.locator(".band-pane__band polygon").getAttribute("points"))!.split(" ");
  expect(points).toHaveLength(band.half.length * 2);
  expect(points[0]).toBe(`${band.column - band.half[0]!},0`);
  const widened = band.half.filter((half) => half > band.thin).length;
  await expect(page.locator(".answer__said")).toHaveText(`${widened} of ${band.half.length} rows widened; ${Math.round(Math.min(...band.half) * 2)} px thin elsewhere.`);
  // The cut: Where draws its two strips on the panorama, from its plan, and Canvas the cut, unstretched.
  const plan = made.cut.outputs.find((one) => one.type === "plan")!.id;
  const read = (await (await request.get(`${host.address}api/artifacts/${plan}/data`, { headers: { Authorization: `Bearer ${host.token}`, Origin: host.origin } })).json()) as { strip: number; on: { width: number; height: number } };
  await openRun(page, host, made.cut.run);
  await expect(viewButton(page, "Where")).toHaveAttribute("aria-pressed", "true");
  const boxes = page.locator(".where-pane__box");
  await expect(boxes).toHaveCount(2);
  await expect(boxes.first().locator(".place-outline__size")).toHaveText(`${read.strip} × ${read.on.height}`);
  await expect(page.locator(".answer__said")).toHaveText(`Cut at the seam: two ${read.strip} px strips side by side, ${read.strip * 2} × ${read.on.height}. Nothing was rescaled.`);
  await viewButton(page, "Canvas").click();
  const figure = page.locator(".viewer__stage .viewer__figure");
  const box = (await figure.boundingBox())!;
  expect(Math.abs(box.width / box.height - (read.strip * 2) / read.on.height)).toBeLessThan(0.02);
});

test("a ramp result shows its tone step chart from its mask, unlike profile's", async ({ page, request, host }) => {
  const made = await seam(request, host, 85);
  const ramp = await ran(request, host, "ramp", { image: made.canvas, mask: made.mask });
  expect(ramp.outcome, JSON.stringify(ramp)).toBe("completed");
  const ramped = ramp.outputs.find((one) => one.type === "mask")!.id;
  const asked: string[] = [];
  page.on("request", (sent) => {
    const read = /\/api\/artifacts\/(sha256:[0-9a-f]{64})\/mask-data$/.exec(new URL(sent.url()).pathname);
    if (read) asked.push(read[1]!);
  });
  await openRun(page, host, ramp.run);
  await expect(viewButton(page, "Tone step")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".viewer__stage svg.chart .chart__line")).toHaveCount(3);
  await expect(page.locator(".answer__said")).toContainText("levels at the line; each side moves 50% of it");
  expect(asked).toContain(ramped);
  // profile's result has no tone step: its band and its mask, no chart.
  await openRun(page, host, made.profile.run);
  await expect(viewButton(page, "Band")).toHaveAttribute("aria-pressed", "true");
  await expect(viewButton(page, "Tone step")).toHaveCount(0);
  await expect(page.locator(".answer__said")).toContainText("A band down the seam");
});
