// Writes src/tokens.css from tokens/paper.json, the design tokens exported from the design
// file (plan mU, task B1b, item 2; spec section 5, "Tokens"): each colour by its name, the
// dark value (the token named `<name>-dark`) under `:root`, which the page shows, and the
// light one under `[data-theme="light"]`, kept so light can return; every other token once,
// under `:root`, at its exact value. `--check` writes nothing and fails when the file is not
// what it would write (`scripts/ui.sh check next`). The colours the frames draw as a token at
// an alpha of their own come from tokens/derived.json (plan mU, task B1c): each is its token's
// value in each theme with the alpha appended.
//
//   node scripts/tokens.mjs [--check]        (run in ui-next/)
import { readFileSync, writeFileSync } from "node:fs";

const SOURCE = "tokens/paper.json";
const DERIVED = "tokens/derived.json";
const TARGET = "src/tokens.css";

/** The tokens.css that the export gives. */
export function render(exported, derived = { derived: [] }) {
  const tokens = exported.tokens;
  if (!Array.isArray(tokens) || tokens.length === 0) throw new Error(`${SOURCE} holds no tokens`);
  const named = new Map();
  for (const token of tokens) {
    if (typeof token.name !== "string" || !/^--[a-z0-9-]+$/.test(token.name)) throw new Error(`a token's name is not a custom property: ${JSON.stringify(token.name)}`);
    if (typeof token.value !== "string" || /[;{}<>\n]/.test(token.value)) throw new Error(`${token.name}'s value cannot be written as one: ${JSON.stringify(token.value)}`);
    if (named.has(token.name)) throw new Error(`${token.name} is named twice`);
    named.set(token.name, token);
  }
  const light = [];
  const dark = [];
  const other = [];
  for (const token of tokens) {
    if (token.type === "color") {
      if (token.name.endsWith("-dark")) {
        const base = token.name.slice(0, -"-dark".length);
        if (!named.has(base)) throw new Error(`${token.name} has no light token ${base}`);
        continue;
      }
      const night = named.get(`${token.name}-dark`);
      if (!night) throw new Error(`${token.name} has no dark token ${token.name}-dark`);
      light.push(`  ${token.name}: ${token.value};`);
      dark.push(`  ${token.name}: ${night.value};`);
    } else {
      other.push(`  ${token.name}: ${token.value};`);
    }
  }
  for (const token of derived.derived ?? []) {
    if (typeof token.name !== "string" || !/^--color-[a-z0-9-]+$/.test(token.name)) throw new Error(`a derived colour's name is not a colour's: ${JSON.stringify(token.name)}`);
    if (named.has(token.name)) throw new Error(`${token.name} is named twice`);
    if (typeof token.alpha !== "string" || !/^[0-9A-F]{2}$/.test(token.alpha)) throw new Error(`${token.name}'s alpha is not two upper-case hexadecimal digits`);
    const base = named.get(token.from);
    const night = named.get(`${token.from}-dark`);
    if (!base || base.type !== "color" || !night) throw new Error(`${token.name} is derived from ${token.from}, which is no colour of the export`);
    for (const [set, value] of [[light, base.value], [dark, night.value]]) {
      if (!/^#[0-9A-F]{6}$/.test(value)) throw new Error(`${token.from} is not an opaque colour, so ${token.name} cannot be derived from it`);
      set.push(`  ${token.name}: ${value}${token.alpha};`);
    }
    named.set(token.name, token);
  }
  return [
    "/* Written by scripts/tokens.mjs from tokens/paper.json, the tokens of the design file, and",
    "   tokens/derived.json, its colours at an alpha: do not edit; change them and run it again.",
    "   Dark under :root, light kept below. */",
    ":root {",
    "  color-scheme: dark;",
    ...dark,
    ...other,
    "}",
    "",
    '[data-theme="light"] {',
    "  color-scheme: light;",
    ...light,
    "}",
    "",
  ].join("\n");
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  const written = render(JSON.parse(readFileSync(SOURCE, "utf8")), JSON.parse(readFileSync(DERIVED, "utf8")));
  if (process.argv.includes("--check")) {
    let current = "";
    try {
      current = readFileSync(TARGET, "utf8");
    } catch {
      // Missing: not what it would write.
    }
    if (current !== written) {
      console.error(`tokens: ${TARGET} is not what ${SOURCE} gives`);
      process.exit(1);
    }
  } else {
    writeFileSync(TARGET, written);
    console.log(`tokens: wrote ${TARGET}`);
  }
}
