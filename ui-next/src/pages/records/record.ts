// A tool's or task's record read as a person's page (frame D3b.2; plan mU, task B9b; O1-11, 43;
// P-F): the record the binary embeds (`docs/reference/tools/<name>.md`, served by
// `GET /api/records/<name>`) is a developer's file, with its method, commands, sources and
// history. The page takes from it what a person choosing a tool reads: when to use it and
// when not, its examples with their pictures and what to look for, what it takes and gives,
// how well it works, how fast it is, and its limits. The rest stays behind "The full record".
// Read with marked's lexer, as tokens, never as HTML: every text is put in as text.
import { Lexer, type Token, type Tokens } from "marked";

/** One picture of an example, by the record's address under `/api/records/`, with its caption. */
export interface ExamplePicture {
  src: string;
  caption: string;
}

export interface RecordExample {
  title: string;
  /** Its heading said it handles this badly: a blind spot. */
  blind: boolean;
  pictures: ExamplePicture[];
  /** "What to look for: …". */
  look: string;
  /** What it was given, by port, in the order the record lists them. */
  inputs: Array<{ port: string; type: string }>;
}

export interface ToolRecord {
  name: string;
  what: string;
  use: string;
  dont: string;
  /** Its inputs, as the record says them. */
  takes: Array<{ name: string; said: string }>;
  outputs: string;
  examples: RecordExample[];
  /** Rung 2's score, when it was measured. */
  score: { auc: number; low: number; high: number; scored: number; items: number; said: string } | null;
  /** Whether it spends nothing, and its time at the largest size measured under 2,000 pixels. */
  free: boolean;
  timed: { size: string; ms: string } | null;
  limits: string[];
}

type Inline = Token & { tokens?: Token[]; text?: string };

/** The words of inline tokens, with marks and code quotes taken off. */
export function plain(tokens: Token[] | undefined): string {
  let out = "";
  for (const token of tokens ?? []) {
    const one = token as Inline;
    if (one.type === "image" || one.type === "html") continue;
    if (one.type === "codespan" || one.type === "escape") out += one.text ?? "";
    else if (one.type === "br") out += " ";
    else if (one.tokens && one.tokens.length) out += plain(one.tokens);
    else out += one.text ?? one.raw ?? "";
  }
  return out.replace(/\s+/g, " ").trim();
}

/** The inline tokens of a list item's first block. */
function itemInline(item: Tokens.ListItem): Token[] {
  const first = item.tokens[0] as Inline | undefined;
  return first?.tokens ?? (first ? [first] : []);
}

/** An item that starts with a bold label: the label, and the words after it. */
function labelled(item: Tokens.ListItem): { label: string; rest: string } {
  const inline = itemInline(item);
  const head = inline[0] as Inline | undefined;
  if (head?.type !== "strong") return { label: "", rest: plain(inline) };
  return { label: plain(head.tokens).replace(/[.:]$/, ""), rest: plain(inline.slice(1)).replace(/^[.:,]\s*/, "") };
}

/** A sentence's first letter in capitals. */
function capital(text: string): string {
  return text ? text[0]!.toUpperCase() + text.slice(1) : text;
}

/** The record's top-level tokens, cut into its `##` sections by heading. */
function sections(tokens: Token[]): Map<string, Token[]> {
  const found = new Map<string, Token[]>();
  let current = "";
  found.set(current, []);
  for (const token of tokens) {
    if (token.type === "heading" && (token as Tokens.Heading).depth === 2) {
      current = (token as Tokens.Heading).text.trim();
      found.set(current, []);
    } else found.get(current)!.push(token);
  }
  return found;
}

function paragraphs(tokens: Token[]): Tokens.Paragraph[] {
  return tokens.filter((token): token is Tokens.Paragraph => token.type === "paragraph");
}

function firstList(tokens: Token[]): Tokens.List | undefined {
  return tokens.find((token): token is Tokens.List => token.type === "list");
}

/** The pictures of an example's table: each cell's image, captioned by its column's heading. */
function picturesOf(table: Tokens.Table): ExamplePicture[] {
  const pictures: ExamplePicture[] = [];
  for (const row of table.rows) {
    row.forEach((cell, at) => {
      const image = (cell.tokens ?? []).find((token) => token.type === "image") as Tokens.Image | undefined;
      if (image) pictures.push({ src: image.href, caption: plain(table.header[at]?.tokens) || image.text });
    });
  }
  return pictures;
}

/** An example's pictures given at the record's paragraph level: `![The map](x.png)`. */
function loosePictures(paragraph: Tokens.Paragraph): ExamplePicture[] {
  return paragraph.tokens.filter((token): token is Tokens.Image => token.type === "image").map((image) => ({ src: image.href, caption: image.text }));
}

/** The examples' inputs, from the table between `<!-- inputs: begin -->` and its end, by example. */
function inputsOf(tokens: Token[]): Map<string, Array<{ port: string; type: string }>> {
  const by = new Map<string, Array<{ port: string; type: string }>>();
  for (const token of tokens) {
    if (token.type !== "table") continue;
    const table = token as Tokens.Table;
    const names = table.header.map((cell) => cell.text.trim().toLowerCase());
    const [example, input, type] = ["example", "input", "type"].map((name) => names.indexOf(name));
    if (example === undefined || example < 0 || input! < 0 || type! < 0) continue;
    for (const row of table.rows) {
      const key = row[example]!.text.trim();
      by.set(key, [...(by.get(key) ?? []), { port: row[input!]!.text.trim(), type: row[type!]!.text.trim() }]);
    }
  }
  return by;
}

function examplesOf(tokens: Token[]): RecordExample[] {
  const examples: RecordExample[] = [];
  let current: RecordExample | null = null;
  let inStore = false;
  let inputs = new Map<string, Array<{ port: string; type: string }>>();
  for (const token of tokens) {
    if (token.type === "heading" && (token as Tokens.Heading).depth === 3) {
      const heading = plain((token as Tokens.Heading).tokens);
      if (/^the inputs, in a store$/i.test(heading)) {
        current = null;
        inStore = true;
        continue;
      }
      inStore = false;
      const blind = /,\s*which it handles badly$/i.test(heading);
      current = { title: heading.replace(/,\s*which it handles badly$/i, ""), blind, pictures: [], look: "", inputs: [] };
      examples.push(current);
      continue;
    }
    if (!current && !inStore && token.type === "table" && picturesOf(token as Tokens.Table).length > 0) {
      // A record whose examples have no headings of their own: one example of all its pictures.
      current = { title: "", blind: false, pictures: [], look: "", inputs: [] };
      examples.push(current);
    }
    if (!current) {
      if (token.type === "table") inputs = new Map([...inputs, ...inputsOf([token])]);
      continue;
    }
    if (token.type === "table") current.pictures.push(...picturesOf(token as Tokens.Table));
    if (token.type === "paragraph") {
      const paragraph = token as Tokens.Paragraph;
      const words = plain(paragraph.tokens);
      if (/^what to look for:/i.test(words) && !current.look) current.look = words.replace(/^what to look for:\s*/i, "");
      else if (!words) current.pictures.push(...loosePictures(paragraph));
    }
  }
  // The inputs table names each example by a short name, in the examples' order.
  const named = [...inputs.values()];
  examples.forEach((example, at) => {
    example.inputs = named[at] ?? [];
  });
  return examples;
}

/** Rung 2's score, from its TOML block and its "What it shows." paragraph. */
function scoreOf(tokens: Token[]): ToolRecord["score"] {
  const code = tokens.find((token): token is Tokens.Code => token.type === "code");
  if (!code) return null;
  const value = (name: string) => {
    const found = new RegExp(`^${name}\\s*=\\s*([0-9.]+)`, "m").exec(code.text);
    return found ? Number(found[1]) : null;
  };
  const [auc, low, high, scored, items] = ["auc", "auc_lower", "auc_upper", "scored", "items"].map(value);
  if (auc === null || auc === undefined || low == null || high == null) return null;
  const shows = paragraphs(tokens)
    .map((one) => plain(one.tokens))
    .find((words) => /^what it shows\.?/i.test(words));
  // Its first two sentences: what the number means, without the set's bookkeeping.
  const said = (shows ?? "").replace(/^what it shows\.?\s*/i, "").split(/(?<=\.)\s+/).slice(0, 2).join(" ");
  return { auc, low, high, scored: scored ?? items ?? 0, items: items ?? scored ?? 0, said };
}

/** The time at the largest size measured up to 1024 pixels on a side, from the timed table. */
function timedOf(tokens: Token[]): ToolRecord["timed"] {
  for (const token of tokens) {
    if (token.type !== "table") continue;
    const table = token as Tokens.Table;
    if (!/image/i.test(table.header[0]?.text ?? "")) continue;
    let best: ToolRecord["timed"] = null;
    for (const row of table.rows) {
      const size = row[0]?.text.trim() ?? "";
      const [width, height] = size.split("x").map(Number);
      if (!width || !height || Math.max(width, height) > 1024) continue;
      best = { size: `${width} × ${height}`, ms: row[1]?.text.trim() ?? "" };
    }
    if (best) return best;
  }
  return null;
}

/** The person's page of a record. */
export function readRecord(name: string, markdown: string): ToolRecord {
  const parts = sections(new Lexer({ gfm: true }).lex(markdown));
  const what = parts.get("What it does") ?? [];
  const items = firstList(what)?.items ?? [];
  const find = (pattern: RegExp) => {
    const item = items.map(labelled).find((one) => pattern.test(one.label));
    return item ? capital(item.rest) : "";
  };
  const args = what.find((token): token is Tokens.Table => token.type === "table" && /argument/i.test(token.header[0]?.text ?? ""));
  const outputs = paragraphs(what)
    .map((one) => plain(one.tokens))
    .find((words) => /^outputs?[.:]/i.test(words));
  const speed = parts.get("Speed and cost") ?? [];
  const limitTable = (parts.get("Limits") ?? []).find((token): token is Tokens.Table => token.type === "table");
  const limitRows = limitTable?.rows.map((row) => capital(plain(row[0]?.tokens)).replace(/([^.])$/, "$1."));
  const limits = limitRows ?? firstList(parts.get("Limits") ?? [])?.items.map((item) => {
    const { label, rest } = labelled(item);
    if (!label) return rest;
    // "Colour alone is not seen (second example)." reads as its label; a lower-case rest goes on the label's sentence.
    if (!rest || rest.startsWith("(")) return `${label}.`;
    if (/^[a-z]/.test(rest)) return `${label} ${rest}`;
    return `${label}. ${rest}`;
  });
  return {
    name,
    what: paragraphs(what)[0] ? plain(paragraphs(what)[0]!.tokens) : "",
    use: find(/^use it/i),
    dont: find(/^do not use it/i),
    takes: (args?.rows ?? []).map((row) => ({ name: plain(row[0]?.tokens), said: plain(row[1]?.tokens) })),
    outputs: (outputs ?? "").replace(/^outputs?[.:]\s*/i, ""),
    examples: examplesOf(parts.get("Examples") ?? []),
    score: scoreOf(parts.get("Rung 2 results") ?? []),
    free: paragraphs(speed).some((one) => /spends nothing/i.test(plain(one.tokens))),
    timed: timedOf(speed),
    limits: limits ?? [],
  };
}

/** A record's picture, by its address relative to the record, as the host serves it, or none. */
export function recordPicture(name: string, src: string): string | null {
  // Only a file of this record's own folder: no scheme, no climbing, no other record.
  if (!/^[a-z0-9_-]+\/[A-Za-z0-9_.-]+\.png$/.test(src) || src.includes("..")) return null;
  if (!src.startsWith(`${name}/`)) return null;
  return `/api/records/${src}`;
}

/** The share of the timed sentence and the score, in the frame's words. */
export function fixed(value: number, places = 2): string {
  return value.toFixed(places);
}
