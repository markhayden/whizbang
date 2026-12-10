// A client for the tests of picking inputs (plan mU, task B2b): each GET answered by the first
// route whose path it starts with, every call recorded, and the rest of the client the form
// reads answered as a quiet host answers.
import { vi } from "vitest";
import { act } from "preact/test-utils";
import type { Client } from "../../../api/client";
import type { Prepared } from "../../../api/types";

export type Routes = Array<[string, (path: string) => unknown]>;

export function fakeClient(routes: Routes = [], prepared: (args: Record<string, unknown>) => Prepared = () => ({ ready: true, handle: "h1", needs: [], bound: 0 })) {
  const settled = new Set<() => void>();
  const made = {
    prepare: vi.fn((_action: string, args: Record<string, unknown>) => Promise.resolve(prepared(args))),
    request: vi.fn((_method: string, path: string): Promise<unknown> => {
      const route = routes.find(([start]) => path.startsWith(start));
      if (!route) return Promise.resolve(path === "/api/spend" ? { epoch: 1, allowance: 10, left: 10 } : {});
      try {
        const answer = route[1](path);
        return answer instanceof Promise ? answer : Promise.resolve(answer);
      } catch (error) {
        return Promise.reject(error);
      }
    }),
    upload: vi.fn((_path: string, _file: Blob): Promise<unknown> => Promise.reject(new Error("no upload expected"))),
    blobUrl: vi.fn((path: string) => Promise.resolve(`blob:${path}`)),
    start: vi.fn(() => Promise.resolve({ run: "run-1", requestId: "r" })),
    openRuns: vi.fn(() => Promise.resolve([] as Array<{ run: string; action: string; started_ms: number; state: string }>)),
    onSettled: vi.fn((listener: () => void) => {
      settled.add(listener);
      return () => void settled.delete(listener);
    }),
    commitLocation: vi.fn((_picture: string, _shape: unknown) => Promise.resolve({ id: `sha256:${"7c".repeat(32)}` })),
    settle: () => {
      for (const listener of settled) listener();
    },
  };
  return made;
}

export type Fake = ReturnType<typeof fakeClient>;

export const asClient = (fake: Fake) => fake as unknown as Client;

/** Lets every answer waiting come back, and the renders after them. */
export async function settle(times = 3) {
  for (let at = 0; at < times; at += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

/** A picture's identity made of one byte, repeated. */
export const idOf = (byte: string) => `sha256:${byte.repeat(32)}`;

/** The paths of every GET the client was asked, in order. */
export const asked = (fake: Fake) => fake.request.mock.calls.map((call) => call[1]);
