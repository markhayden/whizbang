// The tokens are the design file's, exported to tokens/paper.json (colours, sizes and font
// names, no path or link) and written into tokens.css by scripts/tokens.mjs; and no source
// writes a colour that is not a token (plan mU, task B1b, item 2; spec section 5, "Tokens").
import { describe, expect, it } from "vitest";
import { block, file, source, sources } from "./test/files";

interface Token {
  name: string;
  type: string;
  value: string;
  description?: string;
}

const exported = JSON.parse(file("tokens/paper.json")) as { tokens: Token[] };
/** The colours the frames draw as a token at an alpha of their own (plan mU, task B1c). */
const derived = JSON.parse(file("tokens/derived.json")) as { derived: Array<{ name: string; from: string; alpha: string }> };
const tokens = source("tokens.css");

/**
 * A colour written as a value: hexadecimal; a colour function (`rgb(`, `oklch(`,
 * `color-mix(` and the rest); or a named colour given to a colour property in CSS, in a
 * style object, or in an SVG attribute (`fill="white"`, `stroke='red'`, `stop-color`).
 * `none`, `currentColor`, `inherit`, `transparent` and a `var(` are not colours of a
 * component's own. Carried from ui/src/tokens.test.ts.
 */
const COLOUR =
  /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(|(?<![-\w])(?:color|background|background-color|border-color|border(?:-top|-right|-bottom|-left)?-color|outline-color|fill|stroke|stop-color|flood-color|lighting-color|caret-color|accent-color|text-decoration-color|column-rule-color)\s*[=:]\s*["'{]?\s*["']?(?!none\b|currentColor\b|currentcolor\b|inherit\b|initial\b|unset\b|transparent\b|var\(|url\()[a-zA-Z]{3,}/;

/** Every source but the tokens, the tests and their helpers. */
const SOURCES: Record<string, string> = Object.fromEntries(
  sources([".css", ".ts", ".tsx"])
    .filter((path) => path !== "tokens.css" && !/\.test\.tsx?$/.test(path) && !path.startsWith("test/"))
    .map((path) => [path, source(path)]),
);

describe("tokens", () => {
  const dark = block(tokens, ":root");
  const light = block(tokens, '[data-theme="light"]');
  const colours = exported.tokens.filter((token) => token.type === "color");

  it("holds each colour of the export by its exact value, dark under :root and light under the light theme", () => {
    const named = new Map(exported.tokens.map((token) => [token.name, token.value]));
    const bases = colours.filter((token) => !token.name.endsWith("-dark"));
    expect(bases.length).toBe(19);
    for (const token of bases) {
      expect(light.get(token.name), token.name).toBe(token.value);
      expect(dark.get(token.name), token.name).toBe(named.get(`${token.name}-dark`));
    }
  });

  it("holds every other token of the export once, under :root, by its exact value", () => {
    const others = exported.tokens.filter((token) => token.type !== "color");
    expect(others.length).toBeGreaterThan(20);
    for (const token of others) expect(dark.get(token.name), token.name).toBe(token.value);
    expect(dark.get("--font-sans")).toBe('"Inter"');
  });

  it("holds no colour of its own: every colour of tokens.css is one of the export, or one of them at a derived alpha", () => {
    const values = new Set(colours.map((token) => token.value));
    const atAlpha = new Map(derived.derived.map((token) => [token.name, token]));
    expect(atAlpha.size).toBe(10);
    for (const [set, suffix] of [
      [dark, "-dark"],
      [light, ""],
    ] as const) {
      for (const [name, value] of set) {
        if (!name.startsWith("--color-")) continue;
        const one = atAlpha.get(name);
        if (!one) expect(values.has(value), `${name}: ${value}`).toBe(true);
        else expect(value, name).toBe(`${exported.tokens.find((token) => token.name === `${one.from}${suffix}`)?.value}${one.alpha}`);
      }
    }
    expect([...light.keys()].filter((name) => name.startsWith("--color-")).sort()).toEqual([...dark.keys()].filter((name) => name.startsWith("--color-")).sort());
  });

  it("is an export of colours, sizes and font names, with no path or link", () => {
    const text = file("tokens/paper.json");
    expect(text).not.toMatch(/\/|https?:|www\.|\.design\b/i);
    for (const token of exported.tokens) expect(Object.keys(token).every((key) => ["name", "type", "value", "description"].includes(key)), token.name).toBe(true);
  });

  it("fails on a colour written anywhere but the tokens", () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(25);
    const offending: string[] = [];
    for (const [path, text] of Object.entries(SOURCES)) {
      text.split("\n").forEach((line, index) => {
        if (COLOUR.test(line)) offending.push(`${path}:${index + 1}: ${line.trim()}`);
      });
    }
    expect(offending).toEqual([]);
  });

  it("would find a colour written in a component", () => {
    expect(COLOUR.test(".x { color: #1A0806; }")).toBe(true);
    expect(COLOUR.test("background: rgba(0, 0, 0, 0.5)")).toBe(true);
    expect(COLOUR.test("color: white;")).toBe(true);
    expect(COLOUR.test('<path fill="white" />')).toBe(true);
    expect(COLOUR.test("<rect stroke='red' />")).toBe(true);
    expect(COLOUR.test('style={{ color: "rebeccapurple" }}')).toBe(true);
    expect(COLOUR.test("background: color-mix(in srgb, var(--color-ink) 40%, transparent);")).toBe(true);
    expect(COLOUR.test('<stop stop-color="gold" />')).toBe(true);
    expect(COLOUR.test('<path fill="none" stroke="currentColor" />')).toBe(false);
    expect(COLOUR.test("color: inherit; background: transparent; fill: var(--color-ink);")).toBe(false);
    expect(COLOUR.test("stroke-width: 2px; border-color: var(--color-line);")).toBe(false);
    expect(COLOUR.test("#app { height: 100%; }")).toBe(false);
    expect(COLOUR.test("mask={`url(#canvas-mask-${index})`}")).toBe(false);
  });
});
