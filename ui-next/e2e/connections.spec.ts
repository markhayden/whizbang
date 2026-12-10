// Of Chrome's six connections to one host, the page's pictures take at most two a tab, so
// even with two tabs' pictures held open by the host, polls, Stop and Quit find a
// connection (plan m5, "Who may call"; plan mU, task B4a, which shows pictures). The fixture
// holds every `/api/artifacts/…` request open while its script says `hold-pictures`.
import type { Page } from "@playwright/test";
import { expect, test, withHost } from "./fixtures";
import { call, script } from "./models";
import { stored } from "./results";

test("pictures held open take two connections a tab and leave the two that polls, stop and quit need", async ({ page, request, pageDir }) => {
  // A host of its own: the case ends with Quit.
  await withHost(pageDir, [], async (host) => {
    const sent = { Authorization: `Bearer ${host.token}`, Origin: host.origin };
    for (let seed = 300; seed < 306; seed += 1) await stored(request, host, `held-${seed}.png`, seed);
    const image = await stored(request, host, "held.png", 299);

    // The run is held open from now on.
    await script(request, host, "hold");
    // A request is open from when it is sent until its answer's head arrives (which the
    // page sees before it can send a picture again, a 429's retry among them), or it fails.
    const open = new Map<Page, number>();
    let most = 0;
    const counting = (tab: Page) => {
      const artifact = (asked: { url(): string }) => asked.url().includes("/api/artifacts/");
      const held = new Set<object>();
      tab.on("request", (asked) => {
        if (!artifact(asked)) return;
        held.add(asked);
        open.set(tab, held.size);
        most = Math.max(most, held.size);
      });
      const done = (asked: object) => {
        held.delete(asked);
        open.set(tab, held.size);
      };
      tab.on("response", (answer) => done(answer.request()));
      tab.on("requestfinished", done);
      tab.on("requestfailed", done);
    };
    counting(page);
    const args = { image, prompt: "the hose" };
    const prepared = (await (await call(request, host, "POST", "api/prepare", { action: "remove_prompt", arguments: args })).json()) as { handle: string };
    const started = await call(request, host, "POST", "api/runs", { action: "remove_prompt", arguments: args, handle: prepared.handle, request_id: `e2e-held-${Date.now()}` });
    expect(started.status()).toBe(201);
    const run = ((await started.json()) as { run: string }).run;
    await page.goto(host.opening);
    await page.goto(`${host.address}#/run/${run}`);
    await expect(page.locator('.run-steps [data-state="running"]').first()).toBeVisible();
    await expect(page.locator(".viewer__img").first()).toBeVisible();
    // And every picture any tab asks for from now on is held open by the host.
    await script(request, host, "hold-pictures");

    // A second tab's library: its thumbnails are asked for and held, two at a time; the
    // rest wait in the page.
    const other = await page.context().newPage();
    counting(other);
    await other.goto(host.opening);
    await expect.poll(() => open.get(other) ?? 0).toBe(2);

    // The run's tab still polls, and Stop is answered.
    await page.getByRole("region", { name: "Plan" }).getByRole("button", { name: /^Stop/ }).click();
    await expect(page.locator(".run-main .badge").first()).toHaveText("CANCELLED");

    // Quit is answered too, and the host goes.
    const quit = await request.post(`${host.address}api/quit`, { headers: sent });
    expect(quit.status()).toBe(202);
    await expect
      .poll(async () => {
        try {
          await request.get(`${host.address}api/hello`, { headers: sent, timeout: 1_000 });
          return "answering";
        } catch {
          return "gone";
        }
      })
      .toBe("gone");
    // No tab ever held more than two of its connections with pictures.
    expect(most).toBeLessThanOrEqual(2);
    await other.close();
  });
});
