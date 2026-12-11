// Each text and ground of the design, in both themes, held to 4.5 to 1 for text under 18 px
// (WCAG 2.2, 1.4.3). Carried from ui/src/contrast.test.ts (plan mU, task B1b), on the
// design file's tokens and the colours derived from them at an alpha (tokens/derived.json,
// task B1c): a ground written `wash/under` is the wash laid over the opaque ground under it. Text of a disabled control is exempt, as
// WCAG exempts it, and so is `--color-faint`, which is used for nothing else.
import { describe, expect, it } from "vitest";
import { block, source, sources } from "./test/files";

const tokens = source("tokens.css");

type Rgba = [number, number, number, number];

export function parse(hex: string): Rgba {
  const match = /^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/.exec(hex.trim());
  if (!match) throw new Error(`not a colour: ${hex}`);
  const value = parseInt(match[1]!, 16);
  const alpha = match[2] === undefined ? 1 : parseInt(match[2], 16) / 255;
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255, alpha];
}

/** A colour with alpha laid over an opaque one. */
export function over(top: Rgba, under: Rgba): Rgba {
  const a = top[3];
  return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1];
}

function luminance([r, g, b]: Rgba): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function ratio(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The pairs the design draws text with: text, its ground, and where. */
const PAIRS: Array<[string, string, string]> = [
  ["ink", "canvas", "body text on the page"],
  ["canvas", "ink", "the swipe handle's arrows (task B4a)"],
  ["ink", "panel", "panels, rows, the top bar"],
  ["ink", "raised", "fields, wells, menus"],
  ["ink", "hover", "a hovered row, a quiet selection"],
  ["ink", "brass-soft", "a selected row, a tag's fill"],
  ["ink", "lacquer-soft", "a danger fill"],
  ["ink-2", "panel", "body text one step down"],
  ["ink-2", "raised", "body text one step down in a field"],
  ["ink-2", "hover", "body text one step down on a hovered row"],
  ["ink-2", "brass-soft", "a selected row's second line"],
  ["muted", "canvas", "secondary text on the page"],
  ["muted", "panel", "secondary text in a panel"],
  ["muted", "raised", "a hint in a field"],
  ["muted", "hover", "secondary text on a hovered row"],
  ["brass-ink", "brass", "the primary action"],
  ["brass", "panel", "a selection's mark, the focus"],
  ["lacquer", "panel", "danger, a missing key"],
  ["lacquer", "raised", "a field's error"],
  ["lacquer", "lacquer-soft", "a danger fill's words"],
  ["pass", "panel", "held, ready"],
  ["pass", "raised", "ready in a field"],
  ["volt", "panel", "Squint's colour, live progress"],
  ["volt", "raised", "live progress in a field"],
  ["copper", "panel", "Rascal's colour"],
  ["unsure", "panel", "not sure"],
  ["pass", "pass-wash/panel", "a green badge: done, held, approved"],
  ["volt", "volt-wash/panel", "MEASURED"],
  ["unsure", "unsure-wash/panel", "NOT SURE"],
  ["brass", "brass-soft", "NOT CHECKED"],
  ["muted", "hover/panel", "CANCELLED, DRAFT"],
  ["lacquer", "lacquer-soft/panel", "FAILED, ERROR"],
  ["panel", "ink-2", "an open info mark"],
  ["ink", "brass-wash/panel", "a recipient asking to be approved"],
  ["ink-2", "brass-wash/panel", "what an unapproved recipient would receive"],
  ["muted", "brass-wash/panel", "an unapproved recipient's address and use"],
  ["ink", "pass-tint/canvas", "a reproduced replay's title"],
  ["ink-2", "pass-tint/canvas", "what a reproduced replay matched"],
  ["muted", "pass-tint/canvas", "how a reproduced replay ran"],
  ["brass", "raised", "what quitting leaves held"],
  ["ink", "ink-wash/canvas", "the drop zone's title"],
  ["muted", "ink-wash/canvas", "what the drop zone takes"],
];

/**
 * Pairs of the light theme under 4.5 to 1, by the design's light tokens as they are. The
 * page shows the dark theme only; the light set is kept so light can return, and these are
 * the design's to settle before it does. A pair that is fixed must leave this list, and a
 * new one fails.
 */
const LIGHT_SHORTFALLS: string[] = [
  "muted on hover (secondary text on a hovered row): 4.37",
  "brass on panel (a selection's mark, the focus): 1.73",
  "lacquer on raised (a field's error): 4.38",
  "lacquer on lacquer-soft (a danger fill's words): 3.84",
  "pass on panel (held, ready): 3.37",
  "pass on raised (ready in a field): 3.22",
  "volt on panel (Squint's colour, live progress): 2.71",
  "volt on raised (live progress in a field): 2.59",
  "copper on panel (Rascal's colour): 2.87",
  "unsure on panel (not sure): 4.36",
  "pass on pass-wash/panel (a green badge: done, held, approved): 2.81",
  "volt on volt-wash/panel (MEASURED): 2.35",
  "unsure on unsure-wash/panel (NOT SURE): 3.55",
  "brass on brass-soft (NOT CHECKED): 1.56",
  "muted on hover/panel (CANCELLED, DRAFT): 4.37",
  "lacquer on lacquer-soft/panel (FAILED, ERROR): 3.84",
  "muted on pass-tint/canvas (how a reproduced replay ran): 4.17",
  "brass on raised (what quitting leaves held): 1.66",
  "muted on ink-wash/canvas (what the drop zone takes): 4.39",
];

function shortfalls(theme: Map<string, string>): string[] {
  const found: string[] = [];
  for (const [text, ground, where] of PAIRS) {
    const token = (name: string) => {
      const hex = theme.get(`--color-${name}`);
      if (!hex) throw new Error(`no token --color-${name}`);
      return parse(hex);
    };
    const value = (name: string) => {
      const [top, under] = name.split("/") as [string, string | undefined];
      return under ? over(token(top), token(under)) : token(top);
    };
    const r = ratio(value(text), value(ground));
    if (r < 4.5) found.push(`${text} on ${ground} (${where}): ${r.toFixed(2)}`);
  }
  return found;
}

/** Each colour the styles give text (`color:`, not `border-color:`), by its token. */
export function textColours(css: string): Set<string> {
  return new Set([...css.matchAll(/(?<![-\w])color:\s*var\(--color-([a-z0-9-]+)\)/g)].map((m) => m[1]!));
}

/** Text colours exempt from the pairs: faint, kept for disabled and decorative text. */
const EXEMPT = new Set(["faint"]);

describe("contrast", () => {
  it("checks a pair for every colour the styles give text, but the exempt one", () => {
    const used = new Set<string>();
    for (const path of sources([".css"]).filter((p) => p !== "tokens.css")) for (const name of textColours(source(path))) used.add(name);
    const covered = new Set(PAIRS.map(([text]) => text));
    const missing = [...used].filter((name) => !covered.has(name) && !EXEMPT.has(name)).sort();
    expect(missing).toEqual([]);
    expect(used.size).toBeGreaterThan(10);
  });

  it("reads text colours and not border colours", () => {
    expect([...textColours(".a { color: var(--color-ink); border-color: var(--color-brass); }")]).toEqual(["ink"]);
  });

  it("computes the ratios WCAG gives", () => {
    expect(ratio(parse("#000000"), parse("#FFFFFF"))).toBeCloseTo(21, 5);
    expect(ratio(parse("#777777"), parse("#FFFFFF"))).toBeCloseTo(4.48, 2);
    expect(over(parse("#FFFFFF80"), parse("#000000"))[0]).toBeCloseTo(128, 0);
    expect(over(parse("#34D77E29"), parse("#131518"))[3]).toBe(1);
  });

  it("holds every pair of the dark theme, the one the page shows, to 4.5 to 1", () => {
    expect(shortfalls(block(tokens, ":root"))).toEqual([]);
  });

  it("finds in the light theme only the shortfalls it records", () => {
    expect(shortfalls(block(tokens, '[data-theme="light"]'))).toEqual(LIGHT_SHORTFALLS);
  });

  it("keeps the faint text colour for disabled and decorative text: under 4.5 to 1 on every surface", () => {
    const dark = block(tokens, ":root");
    for (const ground of ["panel", "raised", "hover"]) {
      expect(ratio(parse(dark.get("--color-faint")!), parse(dark.get(`--color-${ground}`)!))).toBeLessThan(4.5);
    }
  });
});
