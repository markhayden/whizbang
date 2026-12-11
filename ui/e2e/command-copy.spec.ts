// Copy command (plan mU, task B7; frames D3.3 and D3.4; SPEC.md section 7, row 8 of plan m5's
// acceptance table): a saved run's command, copied from its run page, run in a shell with
// `whizbang` replaced by the fixture's own command line (`play_fixture cli`), whose fakes are
// the host's, against the same store once the host has quit, makes the same call. Carried
// from ui/e2e/command.spec.ts.
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { BINARY, expect, test, withHost } from "./fixtures";
import { openAt, removal } from "./kept";

interface Stored {
  identity: { run: string; parent: string | null };
  asked: { action: string; arguments: Array<{ name: string; value: unknown }>; settings: unknown[]; config: string | null };
  inputs: unknown[];
  models: Array<{ capability: string; backend: string; model: string }>;
  steps: Array<{ run: string }>;
  time: { end_ms: number };
}

/** A word quoted for a POSIX shell. */
function quoted(word: string): string {
  return `'${word.replace(/'/g, `'\\''`)}'`;
}

test("copy command makes the same call in a shell", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    const first = await removal(request, host, "command.png", 51, "the 'hose' and $HOME");
    await openAt(page, host, `#/run/${first}`);
    await expect(page.locator(".run-main .badge").first()).toHaveText("DONE");
    await page.locator(".run-side__foot").getByRole("button", { name: "Copy command" }).click();
    const shown = page.locator(".command__text");
    await expect(shown).toContainText("whizbang ");
    await expect(page.locator(".command__said")).not.toBeEmpty();
    const text = (await shown.textContent()) ?? "";
    // The host quits first: the store has one writer.
    const quit = await request.post(`${host.address}api/quit`, { headers: { Authorization: `Bearer ${host.token}`, Origin: host.origin } });
    expect(quit.status()).toBe(202);
    await host.exited;
    const binary = resolve(BINARY);
    const script = text.replace(/^whizbang /m, `${quoted(binary)} cli `);
    execFileSync("/bin/sh", ["-c", script], { stdio: "pipe" });
    // Every record of the store, as `runs export` writes them.
    const exported = execFileSync(binary, ["cli", "runs", "export", "--store", host.store], { encoding: "utf8" });
    const records: Stored[] = exported
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line) as Stored);
    const byRun = new Map(records.map((record) => [record.identity.run, record]));
    const tops = records.filter((record) => record.identity.parent === null && record.asked.action === "remove_prompt").sort((a, b) => a.time.end_ms - b.time.end_ms);
    expect(tops.map((record) => record.identity.run)).toContain(first);
    const a = byRun.get(first)!;
    const b = tops.find((record) => record.identity.run !== first)!;
    const answered = (record: Stored): string[] => {
      const seen = new Set<string>();
      const walk = (one: Stored | undefined) => {
        if (!one) return;
        for (const model of one.models) seen.add(`${model.capability}:${model.backend}:${model.model}`);
        for (const step of one.steps) walk(byRun.get(step.run));
      };
      walk(record);
      return [...seen].sort();
    };
    // The same call: action, arguments once each default is filled in, inputs, resolved
    // settings, the config, and the backend and model of each need.
    expect(b.asked.action).toBe(a.asked.action);
    const filled = [...a.asked.arguments];
    for (const argument of b.asked.arguments) if (!filled.some((given) => given.name === argument.name)) filled.push(argument);
    const named = (list: Array<{ name: string }>) => [...list].sort((x, y) => x.name.localeCompare(y.name));
    expect(named(b.asked.arguments)).toEqual(named(filled));
    expect(b.asked.arguments.find((argument) => argument.name === "prompt")?.value).toEqual({ text: "the 'hose' and $HOME" });
    expect(b.inputs).toEqual(a.inputs);
    expect(b.asked.settings).toEqual(a.asked.settings);
    expect(b.asked.config).toBe(a.asked.config);
    expect(answered(b)).toEqual(answered(a));
  });
});
