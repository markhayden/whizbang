// The store's pictures as the library lists them (plan mU, task B6): carried from
// ui/src/saved.test.tsx, "the library", with the asking of the host's two routes.
import { describe, expect, it, vi } from "vitest";
import type { Client } from "./client";
import { asPicture, fetchCard, listLibrary, momentWords, shownName, SHOWS, tileLine } from "./library";

const PICTURE = `sha256:${"ab".repeat(32)}`;

describe("the library", () => {
  it("names a picture by the name a person gave, else by its identity, and says its runs or its import", () => {
    expect(shownName({ id: PICTURE, name: "porch.png" })).toBe("porch.png");
    expect(shownName({ id: PICTURE, name: null })).toContain("…");
    expect(shownName({ id: PICTURE, name: null }).startsWith("sha256:")).toBe(true);
    expect(tileLine({ id: PICTURE, name: null, runs: 2, imported: false })).toBe("2 runs");
    expect(tileLine({ id: PICTURE, name: null, runs: 1, imported: true })).toBe("1 run");
    expect(tileLine({ id: PICTURE, name: "x", runs: 0, imported: true })).toBe("imported · not run yet");
    expect(asPicture({ id: PICTURE, name: null, runs: 0, imported: true, width: 64, height: 48, runs_list: [] })).toEqual({ id: PICTURE, name: shownName({ id: PICTURE, name: null }), width: 64, height: 48 });
    expect(momentWords(new Date(2026, 10, 24, 14, 2).getTime())).toBe("24 Nov 14:02");
  });

  it("asks for a chip's page and a card by the identity as it is, and reads a short answer as empty", async () => {
    const request = vi.fn((_method: string, path: string) => Promise.resolve(path.includes("?") ? { pictures: [{ id: PICTURE, name: null, runs: 0, imported: true }], counts: { all: 3 } } : undefined));
    const client = { request } as unknown as Client;
    const page = await listLibrary(client, "inputs", PICTURE, 10);
    expect(request).toHaveBeenLastCalledWith("GET", `/api/library?show=inputs&limit=10&after=${encodeURIComponent(PICTURE)}`);
    expect(page).toEqual({ pictures: [{ id: PICTURE, name: null, runs: 0, imported: true }], more: false, counts: { all: 3, named: 0, inputs: 0, imported: 0 } });
    await fetchCard(client, PICTURE);
    expect(request).toHaveBeenLastCalledWith("GET", `/api/library/${PICTURE}`);
    await fetchCard(client, "../x");
    expect(request).toHaveBeenLastCalledWith("GET", "/api/library/..%2Fx");
    expect(SHOWS.map((show) => show.label)).toEqual(["All", "Named", "Inputs of runs", "Imported"]);
  });
});
