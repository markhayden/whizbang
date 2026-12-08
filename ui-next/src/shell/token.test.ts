// The launch token: carried from ui/src/shell.test.ts, "the token" (plan mU, task B1b).
import { describe, expect, it, vi } from "vitest";
import { takeToken, TOKEN_KEY } from "./token";

const TOKEN = "ab".repeat(32);

function keeper(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), items };
}

describe("the token", () => {
  const at = (hash: string) => ({ hash, pathname: "/", search: "" });
  it("is read from the address, kept, and taken out of the address", () => {
    const kept = keeper();
    const replace = vi.fn();
    expect(takeToken(at(`#k=${TOKEN}`), kept, replace)).toEqual({ token: TOKEN, offered: true, fresh: true });
    expect(kept.items.get(TOKEN_KEY)).toBe(TOKEN);
    expect(replace).toHaveBeenCalledWith("/#/");
  });
  it("reads the address before it replaces it, as the live location changes under it", () => {
    const live = { hash: `#k=${TOKEN}`, pathname: "/", search: "" };
    const taken = takeToken(live, keeper(), (url) => {
      live.hash = url.slice(url.indexOf("#"));
    });
    expect(taken).toEqual({ token: TOKEN, offered: true, fresh: true });
    expect(live.hash).toBe("#/");
  });
  it("takes a token in capitals, and keeps it as the host writes it", () => {
    const kept = keeper();
    expect(takeToken(at(`#k=${TOKEN.toUpperCase()}`), kept, () => undefined)).toEqual({ token: TOKEN, offered: true, fresh: true });
    expect(kept.items.get(TOKEN_KEY)).toBe(TOKEN);
  });
  it("is the one kept before when the address holds none, and nothing is replaced", () => {
    const replace = vi.fn();
    expect(takeToken(at("#/history"), keeper({ [TOKEN_KEY]: TOKEN }), replace)).toEqual({ token: TOKEN, offered: false, fresh: false });
    expect(replace).not.toHaveBeenCalled();
  });
  it("takes out of the bar any hash that begins with #k=, valid or not, and keeps nothing of it", () => {
    for (const hash of ["#k=short", `#k=${TOKEN}&x=1`, `#K=${TOKEN}`, "#k=", `#k=${TOKEN}#/run/r-1`]) {
      const kept = keeper({ [TOKEN_KEY]: "kept" });
      const replace = vi.fn();
      const taken = takeToken(at(hash), kept, replace);
      expect(replace, hash).toHaveBeenCalledWith("/#/");
      expect(kept.items.get(TOKEN_KEY), hash).toBe("kept");
      expect(taken, hash).toEqual({ token: "kept", offered: true, fresh: false });
    }
  });
  it("is null when there is none", () => {
    expect(takeToken(at(""), keeper(), () => undefined).token).toBeNull();
  });
  it("lives for the page when storage refuses it", () => {
    const refusing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(takeToken(at(`#k=${TOKEN}`), refusing, () => undefined).token).toBe(TOKEN);
    expect(takeToken(at(""), refusing, () => undefined).token).toBeNull();
  });
});

