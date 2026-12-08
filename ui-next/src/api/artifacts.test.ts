// Carried from ui/src/client.test.ts (plan mU, task B1b, item 5).
// The client's fetches of artifacts: at most two at once, shared, aborted when nobody waits,
// and their addresses kept in a cache that revokes the oldest (the review of task W1).
import { describe, expect, it, vi } from "vitest";
import { ApiError, ARTIFACTS_AT_ONCE, artifactRetryMs, BLOBS_KEPT, createClient, nameOf, POLL_IDLE_MS, POLL_MS } from "./client";

/** A fetch whose answers the test hands out by hand. */
function held() {
  const waiting: Array<{ path: string; signal?: AbortSignal | null; answer: (status?: number) => void }> = [];
  const fetch = (path: string, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      waiting.push({ path, signal: init?.signal, answer: (status = 200) => resolve(new Response(new Blob(["x"]), { status })) });
    });
  return { waiting, fetch: fetch as unknown as typeof globalThis.fetch };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function blobs() {
  let made = 0;
  const revoked: string[] = [];
  return { revoked, make: () => `blob:test-${(made += 1)}`, revoke: (url: string) => void revoked.push(url) };
}

describe("artifact fetches", () => {
  it("sends at most two at once and the third when one is done", async () => {
    const host = held();
    const client = createClient({ token: "t", fetch: host.fetch, blobs: blobs() });
    expect(ARTIFACTS_AT_ONCE).toBe(2);
    const asked = ["/api/artifacts/a", "/api/artifacts/b", "/api/artifacts/c"].map((path) => client.blobUrl(path));
    await settle();
    expect(host.waiting.map((one) => one.path)).toEqual(["/api/artifacts/a", "/api/artifacts/b"]);
    host.waiting[0]!.answer();
    await asked[0];
    await settle();
    expect(host.waiting.map((one) => one.path)).toEqual(["/api/artifacts/a", "/api/artifacts/b", "/api/artifacts/c"]);
    host.waiting[1]!.answer();
    host.waiting[2]!.answer();
    expect(await Promise.all(asked)).toEqual(["blob:test-1", "blob:test-2", "blob:test-3"]);
  });

  it("aborts a fetch nobody waits for any more, and shares one with whoever still does", async () => {
    const host = held();
    const client = createClient({ token: "t", fetch: host.fetch, blobs: blobs() });
    const first = new AbortController();
    const second = new AbortController();
    const one = client.blobUrl("/api/artifacts/a", first.signal);
    const two = client.blobUrl("/api/artifacts/a", second.signal);
    await settle();
    expect(host.waiting).toHaveLength(1);
    first.abort();
    await expect(one).rejects.toBeInstanceOf(ApiError);
    expect(host.waiting[0]!.signal?.aborted).toBe(false);
    second.abort();
    await expect(two).rejects.toBeInstanceOf(ApiError);
    expect(host.waiting[0]!.signal?.aborted).toBe(true);
    // A queued fetch given up before its turn is never sent.
    const busy = [client.blobUrl("/api/artifacts/b"), client.blobUrl("/api/artifacts/c")];
    const late = new AbortController();
    const queued = client.blobUrl("/api/artifacts/d", late.signal);
    late.abort();
    await expect(queued).rejects.toBeInstanceOf(ApiError);
    await settle();
    host.waiting.slice(1).forEach((one) => one.answer());
    await Promise.all(busy);
    await settle();
    expect(host.waiting.map((one) => one.path)).not.toContain("/api/artifacts/d");
  });

  it("keeps the newest addresses and revokes the oldest", async () => {
    const host = held();
    const made = blobs();
    const client = createClient({ token: "t", fetch: host.fetch, blobs: made });
    for (let at = 0; at <= BLOBS_KEPT; at += 1) {
      const asked = client.blobUrl(`/api/artifacts/${at}`);
      await settle();
      host.waiting[host.waiting.length - 1]!.answer();
      await asked;
    }
    expect(made.revoked).toEqual(["blob:test-1"]);
    // One still kept is answered from the cache, with no fetch.
    const sent = host.waiting.length;
    expect(await client.blobUrl("/api/artifacts/5")).toBe("blob:test-6");
    expect(host.waiting).toHaveLength(sent);
  });
});

describe("an artifact the host is too busy for", () => {
  it("is asked again after its Retry-After, keeping its place, and shown", async () => {
    const answers = [
      new Response(JSON.stringify({ error: "at most two thumbnails are made at once" }), { status: 429, headers: { "Retry-After": "1" } }),
      new Response(new Blob(["png"]), { status: 200 }),
    ];
    const asked: string[] = [];
    const fetch = (path: string) => {
      asked.push(path);
      return Promise.resolve(answers.shift()!);
    };
    const waited: number[] = [];
    const client = createClient({
      token: "t",
      fetch: fetch as unknown as typeof globalThis.fetch,
      blobs: blobs(),
      pause: (ms) => {
        waited.push(ms);
        return Promise.resolve();
      },
    });
    expect(await client.blobUrl("/api/artifacts/a/thumb?edge=256")).toBe("blob:test-1");
    expect(asked).toEqual(["/api/artifacts/a/thumb?edge=256", "/api/artifacts/a/thumb?edge=256"]);
    expect(waited).toEqual([1000]);
  });

  it("waits longer each time, at most four seconds", () => {
    expect([1, 2, 3, 4].map((attempt) => artifactRetryMs(null, attempt))).toEqual([1000, 2000, 4000, 4000]);
    expect(artifactRetryMs("2", 1)).toBe(2000);
    expect(artifactRetryMs("bogus", 2)).toBe(2000);
  });
});

describe("the addresses a mounted picture holds", () => {
  it("are not revoked past the cache's size until they are let go", async () => {
    const host = held();
    const made = blobs();
    const client = createClient({ token: "t", fetch: host.fetch, blobs: made });
    // The first is held by a picture on screen.
    const holder = new AbortController();
    const first = client.blobUrl("/api/artifacts/0", holder.signal);
    await settle();
    host.waiting[0]!.answer();
    expect(await first).toBe("blob:test-1");
    for (let at = 1; at <= BLOBS_KEPT + 1; at += 1) {
      const asked = client.blobUrl(`/api/artifacts/${at}`);
      await settle();
      host.waiting[host.waiting.length - 1]!.answer();
      await asked;
    }
    // Two past the size: the oldest nobody holds goes, and the held one stays.
    expect(made.revoked).not.toContain("blob:test-1");
    expect(made.revoked).toEqual(["blob:test-2", "blob:test-3"]);
    // Let go (the picture unmounts): kept while the cache has room, and the oldest to go
    // once one more comes past the size.
    holder.abort();
    expect(made.revoked).not.toContain("blob:test-1");
    const more = client.blobUrl(`/api/artifacts/${BLOBS_KEPT + 2}`);
    await settle();
    host.waiting[host.waiting.length - 1]!.answer();
    await more;
    expect(made.revoked).toEqual(["blob:test-2", "blob:test-3", "blob:test-1"]);
  });
});

describe("a file's name as sent", () => {
  it("is cut between code points", () => {
    const name = `${"a".repeat(199)}\u{1F4F7}tail.png`;
    const cut = nameOf({ name });
    expect(Array.from(cut)).toHaveLength(200);
    expect(cut.endsWith("\u{1F4F7}")).toBe(true);
    expect(nameOf({ name: "short.png" })).toBe("short.png");
  });
});

describe("an upload the host is too busy for", () => {
  it("is sent again after its Retry-After, and kept", async () => {
    const answers = [
      new Response(JSON.stringify({ error: "at most two uploads at once" }), { status: 429, headers: { "Retry-After": "2" } }),
      new Response(JSON.stringify({ id: "sha256:a", name: "porch.png" }), { status: 201 }),
    ];
    const sent: string[] = [];
    const fetch = (path: string, init?: RequestInit) => {
      sent.push(`${init?.method} ${path}`);
      return Promise.resolve(answers.shift()!);
    };
    const waited: number[] = [];
    const client = createClient({
      token: "t",
      fetch: fetch as unknown as typeof globalThis.fetch,
      pause: (ms) => {
        waited.push(ms);
        return Promise.resolve();
      },
    });
    const kept = await client.uploadPicture(new File([new Uint8Array([1, 2, 3])], "porch.png", { type: "image/png" }));
    expect(kept).toEqual({ id: "sha256:a", name: "porch.png" });
    expect(sent).toEqual(["POST /api/pictures?name=porch.png", "POST /api/pictures?name=porch.png"]);
    expect(waited).toEqual([2000]);
  });

  it("is given up after its tries, with the host's sentence", async () => {
    const fetch = () => Promise.resolve(new Response(JSON.stringify({ error: "busy" }), { status: 429 }));
    const client = createClient({ token: "t", fetch: fetch as unknown as typeof globalThis.fetch, pause: () => Promise.resolve() });
    await expect(client.uploadPicture(new File([new Uint8Array([1])], "a.png", { type: "image/png" }))).rejects.toMatchObject({ status: 429, message: "busy" });
  });
});

describe("a run followed on screen", () => {
  it("is asked again soon while events come, and about once a second while a step runs without any", async () => {
    vi.useFakeTimers();
    try {
      // Events at the first two answers, then none for a long step.
      let asked = 0;
      const at: number[] = [];
      const fetch = () => {
        asked += 1;
        at.push(Date.now());
        const next = Math.min(asked, 2);
        return Promise.resolve(new Response(JSON.stringify({ run: "r", state: "running", events: [], next, skipped: 0 }), { status: 200 }));
      };
      const client = createClient({ token: "t", fetch: fetch as unknown as typeof globalThis.fetch });
      const stop = client.pollRun("r", () => undefined);
      await vi.advanceTimersByTimeAsync(10_000);
      stop();
      const gaps = at.slice(1).map((one, index) => one - at[index]!);
      expect(gaps.slice(0, 2)).toEqual([POLL_MS, POLL_MS]);
      expect(gaps.slice(2, 4)).toEqual([500, POLL_IDLE_MS]);
      expect(Math.max(...gaps)).toBe(POLL_IDLE_MS);
      // Ten seconds of a long step: about ten asks, not forty.
      expect(asked).toBeLessThan(15);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps an install's poll at 250 ms when told not to back off", async () => {
    vi.useFakeTimers();
    try {
      const at: number[] = [];
      const fetch = () => {
        at.push(Date.now());
        return Promise.resolve(new Response(JSON.stringify({ models: [] }), { status: 200 }));
      };
      const client = createClient({ token: "t", fetch: fetch as unknown as typeof globalThis.fetch });
      const stop = client.poll(() => "/api/models", () => ({ after: 0, done: false }), undefined, { backoff: false });
      await vi.advanceTimersByTimeAsync(2_000);
      stop();
      const gaps = at.slice(1).map((one, index) => one - at[index]!);
      expect(gaps.length).toBeGreaterThan(5);
      expect(new Set(gaps)).toEqual(new Set([POLL_MS]));
    } finally {
      vi.useRealTimers();
    }
  });

  it("says the books may have changed once it has ended", async () => {
    const fetch = () => Promise.resolve(new Response(JSON.stringify({ run: "r", state: "ended", outcome: "completed", events: [], next: 0, skipped: 0 }), { status: 200 }));
    const client = createClient({ token: "t", fetch: fetch as unknown as typeof globalThis.fetch });
    let heard = 0;
    client.onSettled(() => (heard += 1));
    client.pollRun("r", () => undefined);
    await settle();
    await settle();
    expect(heard).toBe(1);
  });
});
