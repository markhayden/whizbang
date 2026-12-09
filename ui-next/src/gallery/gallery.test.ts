// The gallery is in the gallery build alone (plan mU, task B1c, item 3): the production
// build, which scripts/ui.sh check next writes and names in WHIZBANG_UI_NEXT_DIST before the
// unit tests run, holds none of its route, its module or its words.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { source } from "../test/files";

/** What only the gallery's sources hold: its route, its page's title, its classes' prefix. */
const MARKS = ["#/components", "Components · v1.0", "gallery__"];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe("gallery", () => {
  it("the production build holds no gallery", () => {
    // Named by scripts/ui.sh check next, which has just written it; never an older dist/ left behind.
    const dist = process.env.WHIZBANG_UI_NEXT_DIST;
    if (!dist) throw new Error("WHIZBANG_UI_NEXT_DIST names no production build: run scripts/ui.sh check next");
    const built = files(dist);
    expect(built.some((path) => path.endsWith("index.html"))).toBe(true);
    expect(built.some((path) => /\/assets\/index-[\w-]+\.js$/.test(path))).toBe(true);
    expect(built.filter((path) => /gallery/i.test(path.slice(dist.length)))).toEqual([]);
    for (const path of built.filter((one) => /\.(js|css|html)$/.test(one))) {
      const text = readFileSync(path, "utf8");
      for (const mark of MARKS) expect(text.includes(mark), `${path} holds ${mark}`).toBe(false);
    }
  });

  it("looks for marks the gallery's sources do hold", () => {
    const sources = source("gallery/route.ts") + source("gallery/Gallery.tsx") + source("gallery/gallery.css");
    for (const mark of MARKS) expect(sources.includes(mark), mark).toBe(true);
    expect(source("main.tsx")).toMatch(/if \(__GALLERY__\) \{\s*void import\("\.\/gallery\/route"\)/);
  });
});
