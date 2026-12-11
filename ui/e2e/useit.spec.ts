// Use it › In your app (plan mU, task B5b; frame 05b; D-05): a run's calls as the host
// writes them from its records, in five forms by tab, none holding the token or the store's
// path, the inputs that are files you give named, the structured result's shape shown, and
// the code shown copied.
import { expect, test } from "./fixtures";
import { give, openForm } from "./form";
import { api, badge, runWhenReady, type Recorded } from "./run";
import { formText, inYourApp } from "./useit";

test("in your app shows the call sequence in five forms and copies one", async ({ page, host, context, request }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: host.origin });
  await openForm(page, host, "#/k/rascal/remove_prompt");
  await give(page, "image", "app.png", 61);
  await page.locator("#field-prompt").fill("the hose");
  const run = await runWhenReady(page);
  await expect(badge(page)).toHaveText("DONE");
  const picture = (await api<Recorded>(request, host, `/api/runs/${run}/record`)).inputs.find((input) => input.port === "image")!.id;
  const dialog = await inYourApp(page);
  await expect(dialog.getByRole("tab")).toHaveText(["Command line", "Python", "TypeScript", "curl", "MCP"]);
  const wanted: Record<string, string[]> = {
    "Command line": ["whizbang rascal remove-prompt", '--image="$IMAGE"', '--store="$WHIZBANG_STORE"', `IMAGE=${picture}`],
    Python: ['call_1 = call("remove_prompt"', 'os.environ["WHIZBANG_TOKEN"]', `IMAGE = "${picture}"`],
    TypeScript: ['const call1 = await call("remove_prompt"', "process.env.WHIZBANG_TOKEN"],
    curl: ["CALL_1=$(call 'remove_prompt'", "Bearer $WHIZBANG_TOKEN"],
    MCP: ['"method": "tools/call"'],
  };
  for (const [tab, holds] of Object.entries(wanted)) {
    const text = await formText(page, tab);
    for (const one of holds) expect(text, tab).toContain(one);
    if (tab !== "MCP") expect(text, tab).toContain(run);
    expect(text, tab).not.toContain(host.token);
    expect(text, tab).not.toContain(host.store);
  }
  // MCP's form is the message a client sends, the call as the run made it.
  const messages = JSON.parse(await formText(page, "MCP")) as Array<{ params: { name: string; arguments: Record<string, unknown> } }>;
  expect(messages).toHaveLength(1);
  expect(messages[0]!.params.name).toBe("remove_prompt");
  expect(messages[0]!.params.arguments).toMatchObject({ image: picture, prompt: "the hose" });
  await expect(dialog.locator(".use-it__needs-line")).toContainText("1 call");
  await expect(dialog.locator(".use-it__needs-line")).toContainText("IMAGE: a file you give");
  await expect(dialog.locator(".use-it__shape")).toContainText("result/1");
  await expect(dialog.locator(".use-it__shape")).toContainText("outputs: [{ port, type, id, fetch }]");
  // Copied: the code shown, on the clipboard.
  const shown = await formText(page, "Python");
  await dialog.getByRole("button", { name: /^Copy code/ }).click();
  await expect(dialog.getByRole("status")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown);
  // Back to In whizbang.
  await dialog.getByRole("button", { name: "In whizbang" }).click();
  await expect(dialog.locator(".use-it__find")).toBeVisible();
});
