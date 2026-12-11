// No source of the interface puts text into the page as markup: every text a component is
// given is put in as text. Carried from ui/src/markup.test.ts (plan mU, task B1b): a source
// that reaches for a way to write markup fails here, so the one wrapper the report needs
// (B7, shown only inside its isolated frame) must be allowed below by its path, on purpose
// and reviewed.
import { describe, expect, it } from "vitest";
import { source, sources } from "./test/files";

/** The ways to write markup into a document. */
const MARKUP = /dangerouslySetInnerHTML|\binnerHTML\b|\bouterHTML\s*=|insertAdjacentHTML|document\.write\s*\(|createContextualFragment|\bsrcdoc\b/;

/** Sources allowed to write markup, each with its reason. */
const ALLOWED = new Map<string, string>([
  ["isolated/isolated.tsx", "the one wrapper (ADR 0043; plan mU, task B7): a record's Markdown through marked, raw HTML escaped and addresses held to http, https, fragments and relative, shown only in the sandboxed frame it makes, which also shows a report"],
]);

describe("markup", () => {
  it("is written by no source of the interface", () => {
    const offending: string[] = [];
    const read = sources([".ts", ".tsx"]).filter((p) => p !== "markup.test.ts" && !ALLOWED.has(p));
    expect(read.length).toBeGreaterThan(5);
    for (const path of read) {
      source(path)
        .split("\n")
        .forEach((line, index) => {
          if (MARKUP.test(line)) offending.push(`${path}:${index + 1}: ${line.trim()}`);
        });
    }
    expect(offending).toEqual([]);
  });

  it("would find each way of writing it", () => {
    for (const line of [
      "<div dangerouslySetInnerHTML={{ __html: text }} />",
      "element.innerHTML = text;",
      "element.outerHTML = text;",
      'element.insertAdjacentHTML("beforeend", text);',
      "document.write(text);",
      "range.createContextualFragment(text);",
      "<iframe srcdoc={text} />",
    ]) {
      expect(MARKUP.test(line), line).toBe(true);
    }
    expect(MARKUP.test("element.textContent = text;")).toBe(false);
  });
});
