// The glossary is the only source of tooltip words (plan mU, task B1c; spec section 5,
// "Copy"): every info mark a source draws names a term the glossary has, and the mark of a
// term it lacks shows nothing.
import { describe, expect, it } from "vitest";
import { source, sources } from "../test/files";
import { GLOSSARY, termOf } from "./glossary";

/** Each term an info mark is drawn with in a source: `<InfoTip term="…"`. */
export function tooltipTerms(text: string): string[] {
  return [...text.matchAll(/<InfoTip\b[^>]*?\bterm=(?:"([^"]*)"|\{([^}]*)\})/g)].map((match) => match[1] ?? `{${match[2]}}`);
}

describe("glossary", () => {
  it("names each term once", () => {
    const names = GLOSSARY.map((one) => one.term);
    expect(new Set(names).size).toBe(names.length);
    expect(termOf("fill")?.section).toBe("Painting");
    expect(termOf("no such term")).toBeUndefined();
  });

  it("has every term a tooltip in a source names, written as a word", () => {
    const missing: string[] = [];
    let found = 0;
    for (const path of sources([".tsx"]).filter((p) => !/\.test\.tsx$/.test(p))) {
      for (const term of tooltipTerms(source(path))) {
        found += 1;
        if (!termOf(term)) missing.push(`${path}: ${term}`);
      }
    }
    expect(found).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it("fails on a tooltip whose term is not in the glossary, and on one not written as a word", () => {
    const named = tooltipTerms('<InfoTip term="fill" /> <InfoTip open term="lasso" link={x} /> <InfoTip term={name} />');
    expect(named).toEqual(["fill", "lasso", "{name}"]);
    expect(named.filter((term) => !termOf(term))).toEqual(["lasso", "{name}"]);
  });
});
