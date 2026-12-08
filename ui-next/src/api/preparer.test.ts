// Carried from ui/src/preparer.test.ts (plan mU, task B1b, item 5).
// Preparing on every change: once a pause, and only the newest answer shown (plan m5, task W1, item 5).
import { describe, expect, it } from "vitest";
import type { Prepared } from "./types";
import { callKey, createPreparer } from "./preparer";

function timers() {
  const pending: Array<{ run: () => void; id: number }> = [];
  let next = 0;
  return {
    pending,
    set: (run: () => void) => {
      next += 1;
      pending.push({ run, id: next });
      return next;
    },
    clear: (id: unknown) => {
      const at = pending.findIndex((one) => one.id === id);
      if (at >= 0) pending.splice(at, 1);
    },
    fire: () => pending.splice(0).forEach((one) => one.run()),
  };
}

describe("the preparer", () => {
  it("prepares once after a run of changes, with the last arguments", () => {
    const clock = timers();
    const sent: unknown[] = [];
    const preparer = createPreparer({ prepare: (_, args) => (sent.push(args), new Promise<Prepared>(() => undefined)), onAnswer: () => undefined, onError: () => undefined, onBusy: () => undefined, timers: clock });
    preparer.change("t", { a: 1 });
    preparer.change("t", { a: 2 });
    preparer.change("t", { a: 3 });
    expect(sent).toEqual([]);
    clock.fire();
    expect(sent).toEqual([{ a: 3 }]);
  });

  it("drops the answer of an older preparation than the newest sent", async () => {
    const clock = timers();
    const answers: Prepared[] = [];
    const resolvers: Array<(answer: Prepared) => void> = [];
    const preparer = createPreparer({
      prepare: () => new Promise<Prepared>((resolve) => resolvers.push(resolve)),
      onAnswer: (answer) => answers.push(answer),
      onError: () => undefined,
      onBusy: () => undefined,
      timers: clock,
    });
    preparer.now("t", { a: 1 });
    preparer.now("t", { a: 2 });
    resolvers[1]!({ ready: true, handle: "new" });
    resolvers[0]!({ ready: true, handle: "old" });
    await Promise.resolve();
    await Promise.resolve();
    expect(answers.map((a) => a.handle)).toEqual(["new"]);
    preparer.stop();
    preparer.change("t", {});
    expect(clock.pending).toHaveLength(0);
  });

  it("drops an answer that comes back after a change, before the changed call is sent (finding O1-33)", async () => {
    const clock = timers();
    const answers: Array<{ handle: string | undefined; args: Record<string, unknown> }> = [];
    const busy: boolean[] = [];
    const resolvers: Array<(answer: Prepared) => void> = [];
    const preparer = createPreparer({
      prepare: () => new Promise<Prepared>((resolve) => resolvers.push(resolve)),
      onAnswer: (answer, call) => answers.push({ handle: answer.handle ?? undefined, args: call.args }),
      onError: () => undefined,
      onBusy: (now) => busy.push(now),
      timers: clock,
    });
    preparer.change("t", { a: 1 });
    clock.fire();
    preparer.change("t", { a: 2 });
    resolvers[0]!({ ready: true, handle: "old" });
    await Promise.resolve();
    await Promise.resolve();
    expect(answers).toEqual([]);
    expect(busy.at(-1)).toBe(true);
    clock.fire();
    resolvers[1]!({ ready: true, handle: "new" });
    await Promise.resolve();
    await Promise.resolve();
    expect(answers).toEqual([{ handle: "new", args: { a: 2 } }]);
    expect(busy.at(-1)).toBe(false);
  });

  it("keys a call by its arguments whatever order they were set in", () => {
    expect(callKey("t", { a: 1, b: { d: [1, { f: 2, e: 3 }], c: 4 } })).toBe(callKey("t", { b: { c: 4, d: [1, { e: 3, f: 2 }] }, a: 1 }));
    expect(callKey("t", { a: 1 })).not.toBe(callKey("u", { a: 1 }));
    expect(callKey("t", { a: 1 })).not.toBe(callKey("t", { a: 2 }));
  });
});
