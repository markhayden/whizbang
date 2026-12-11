// Reports (plan mU, task B7; frame D3.4; SPEC.md section 7, "Reports for both tools shown in
// place and still readable after a restart; squint's exported as a document", and squint's
// "Report viewer and export"): a rascal result's and a squint result's evidence in the
// isolated frame, the same after a restart, squint's exported as one offline document, text
// with markup shown as text, and a frame that reaches neither the page nor the API. Carried
// from ui/e2e/report.spec.ts, with its Export run, the run's archive (plan mU, task P1).
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { check, openReport, picturesDecoded, removal, withKeptHost } from "./kept";
import { script } from "./models";

test.afterEach(async ({ request, host }) => {
  await script(request, host, "reset");
});

test("a rascal result: steps, masks and cost in place, pictures decoded, styles applied", async ({ page, request, host }) => {
  const run = await removal(request, host, "report-porch.png", 41);
  const frame = await openReport(page, host, run);
  await expect(page.locator(".report__title")).toHaveText("Remove what you name");
  await expect(page.locator(".report .badge")).toHaveText("DONE");
  await expect(page.locator(".report__eyebrow")).toContainText(`RUN ${run}`);
  await expect(page.locator(".report__eyebrow")).toContainText("$0.04");
  await expect(page.locator(".report__kept-port")).toHaveText(["image"]);
  await expect(frame.locator("h1")).toHaveText("Remove what you name");
  await expect(frame.locator("h2", { hasText: "Masks over the picture" })).toBeVisible();
  await expect(frame.locator("h2", { hasText: "Steps" })).toBeVisible();
  await expect(frame.locator("td", { hasText: /^segment/ }).first()).toBeVisible();
  await expect(frame.locator("td", { hasText: /^fill/ }).first()).toBeVisible();
  await expect(frame.locator("p", { hasText: "Settled in all" })).toContainText("$0.0400");
  expect(await picturesDecoded(frame)).toBeGreaterThanOrEqual(3);
  // Its own style sheet applied: headings in capitals on its dark ground.
  const look = await frame.locator("h2").first().evaluate((h2) => ({ caps: getComputedStyle(h2).textTransform, ground: getComputedStyle(document.body).backgroundColor }));
  expect(look).toEqual({ caps: "uppercase", ground: "rgb(15, 17, 20)" });
});

test("a squint result: verdict, findings and places on the picture", async ({ page, request, host }) => {
  await script(request, host, "fail,placed");
  const run = await check(request, host, "report-attic.png", 42);
  const frame = await openReport(page, host, run);
  await expect(page.locator(".report .badge")).toHaveText("FAILED");
  await expect(page.locator(".report__said")).toHaveText("The check failed: the edit doesn't do what it was asked.");
  await expect(frame.locator(".verdict")).toHaveText("FAIL");
  await expect(frame.locator("h2", { hasText: "Findings" })).toBeVisible();
  await expect(frame.locator("td", { hasText: "violation" }).first()).toBeVisible();
  await expect(frame.locator("figcaption", { hasText: "1 place the judge found" })).toBeVisible();
  await expect(frame.locator("svg rect")).toHaveCount(1);
  await expect(frame.locator(".turn")).toContainText("calls submit_verdict");
  expect(await picturesDecoded(frame)).toBeGreaterThanOrEqual(1);
});

test("both read the same after a restart", async ({ page, request, pageDir }) => {
  await withKeptHost(pageDir, async (kept) => {
    const removed = await removal(request, kept.host, "again-porch.png", 43);
    const checked = await check(request, kept.host, "again-kitchen.png", 44);
    const read = async (run: string) => {
      const frame = await openReport(page, kept.host, run);
      await expect(page.locator(".report .badge")).toBeVisible();
      return [await page.locator(".report__head").innerText(), await frame.locator("body").innerText()];
    };
    const before = [await read(removed), await read(checked)];
    await kept.restart();
    expect([await read(removed), await read(checked)]).toEqual(before);
  });
});

test("squint's export is one offline document with its pictures", async ({ page, context, request, host }) => {
  await script(request, host, "fail");
  const run = await check(request, host, "export-attic.png", 45);
  await openReport(page, host, run);
  const exportMenu = page.locator(".report__actions").getByRole("button", { name: /^Export/ });
  await exportMenu.click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: /This page, as one file/ }).click()]);
  expect(download.suggestedFilename()).toBe(`reality-checks-${run}.html`);
  const saved = test.info().outputPath(download.suggestedFilename());
  await download.saveAs(saved);
  const html = readFileSync(saved, "utf8");
  expect(html).not.toMatch(/https?:\/\//);
  expect(html).not.toMatch(/<script/i);
  // Opened alone, with the network off: it asks for nothing, and its pictures are there.
  const alone = await context.newPage();
  const asked: string[] = [];
  alone.on("request", (one) => {
    if (!one.url().startsWith("file:") && !one.url().startsWith("data:")) asked.push(one.url());
  });
  await context.setOffline(true);
  try {
    await alone.goto(`file://${saved}`);
    await expect(alone.locator(".verdict")).toHaveText("FAIL");
    const decoded = await alone.locator("img").evaluateAll((all) => all.map((img) => (img as HTMLImageElement).naturalWidth > 0));
    expect(decoded.length).toBeGreaterThan(0);
    expect(decoded.every(Boolean)).toBe(true);
    expect(asked).toEqual([]);
  } finally {
    await context.setOffline(false);
    await alone.close();
  }
  // The run, as a bundle, is a download too.
  await exportMenu.click();
  const [bundle] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: /The run, as a bundle/ }).click()]);
  expect(bundle.suggestedFilename()).toBe(`reality-checks-${run}.whizbang-bundle`);
  // Export run: the run's archive, its record and outputs, as one .tar (plan mU, task P1).
  await exportMenu.click();
  const [archive] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: /Export run/ }).click()]);
  expect(archive.suggestedFilename()).toBe(`reality-checks-${run}.tar`);
  const tar = readFileSync(await archive.path());
  expect(tar.subarray(257, 262).toString("latin1")).toBe("ustar");
  await expect(page.locator(".report__saved")).toHaveText(`Saved reality-checks-${run}.tar.`);
});

test("model and tool text with markup shows as text", async ({ page, request, host }) => {
  await script(request, host, "markup");
  const brief = `<img src=x onerror="document.title='ran'"> a kitchen`;
  const run = await check(request, host, "markup.png", 46, "brief-compliance", brief);
  const frame = await openReport(page, host, run);
  await expect(page.locator(".report .badge")).toHaveText("HELD");
  await expect(frame.locator("h2", { hasText: "Reasons" })).toBeVisible();
  await expect(frame.locator("li").first()).toContainText(`<img src=x onerror="document.title='ran'"><script>document.title='ran'</script> held`);
  await expect(frame.locator("body")).toContainText(`<img src=x onerror=`);
  // The markup made no element, in the frame or the page, and ran nothing.
  expect(await frame.locator("img[onerror], script").count()).toBe(0);
  expect(await page.locator("img[onerror], .report script").count()).toBe(0);
  expect(await page.title()).not.toBe("ran");
});

test("the report frame cannot read the page", async ({ page, request, host }) => {
  const run = await removal(request, host, "frame-porch.png", 47);
  // Every request a frame of the page makes, from the moment the report opens.
  const fromFrame: string[] = [];
  page.on("request", (one) => {
    if (one.frame() !== page.mainFrame() && !one.url().startsWith("data:")) fromFrame.push(one.url());
  });
  await openReport(page, host, run);
  // Opened with its pictures inline: the frame itself asked for nothing.
  expect(fromFrame).toEqual([]);
  // Sandboxed with nothing allowed: no scripts, and no origin of the page's.
  expect(await page.locator("iframe.isolated-frame").getAttribute("sandbox")).toBe("");
  expect(await page.evaluate(() => sessionStorage.length > 0)).toBe(true);
  const frame = page.frames().find((one) => one !== page.mainFrame());
  if (!frame) throw new Error("no frame");
  // What its document would reach, tried from inside it (by the test's own script: the
  // document runs none). A fetch of the API from its origin of none is refused, or its
  // answer cannot be read; and it holds no token to send.
  const tried = await frame.evaluate(async () => {
    const said: Record<string, string> = { origin: String(self.origin) };
    try {
      said.storage = String(sessionStorage.length);
    } catch {
      said.storage = "refused";
    }
    try {
      said.parent = String(window.parent.sessionStorage.length);
    } catch {
      said.parent = "refused";
    }
    try {
      const answer = await fetch("/api/hello");
      said.api = String(answer.status);
    } catch {
      said.api = "refused";
    }
    return said;
  });
  expect(tried.origin).toBe("null");
  expect(tried.storage).toBe("refused");
  expect(tried.parent).toBe("refused");
  expect(tried.api).not.toBe("200");
});
