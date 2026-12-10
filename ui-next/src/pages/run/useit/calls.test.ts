import { describe, expect, it } from "vitest";
import { copied, FORMS, placeholderLines, shownOf, type Calls } from "./calls";
import { inField } from "./InYourApp";

const CALLS: Calls = {
  run: "2-1",
  calls: [
    { call: 1, run: "1-1", action: "remove_checked", before: { call: 2, link: "job_of" } },
    { call: 2, run: "2-1", action: "source-fidelity", before: null },
  ],
  placeholders: [
    { name: "IMAGE", id: `sha256:${"a".repeat(64)}`, port: "image", several: false },
    { name: "MASK", id: `sha256:${"b".repeat(64)}`, port: "mask", several: true },
  ],
  several: true,
  forms: [
    { form: "cli", text: null, why: "no command line runs <b>this</b>" },
    { form: "python", text: "call_1 = call(\"remove_checked\", {})\n", why: null },
    { form: "typescript", text: "const call1 = await call(\"remove_checked\", {});\n", why: null },
    { form: "curl", text: "CALL_1=$(call 'remove_checked' \"$(jq -n '{}')\")\n", why: null },
    { form: "mcp", text: "[\n]\n", why: null },
  ],
};

describe("in your app", () => {
  it("shows each form's code as the host wrote it, and why when a form says nothing", () => {
    expect(FORMS).toEqual(["cli", "python", "typescript", "curl", "mcp"]);
    const python = shownOf(CALLS, "python");
    expect(python.said).toBe(true);
    expect(python.code).toBe(CALLS.forms[1]!.text);
    expect(python.reach).toBe("HTTP server");
    expect(python.needs).toContain("2 calls");
    expect(python.needs).toContain("WHIZBANG_TOKEN");
    const cli = shownOf(CALLS, "cli");
    expect(cli.said).toBe(false);
    expect(cli.code).toBe("No command line says these calls: no command line runs <b>this</b>");
  });

  it("says a sequence cut short at the host's limit", () => {
    expect(shownOf({ ...CALLS, cut_short: true }, "python").needs).toContain("cut short");
    expect(shownOf(CALLS, "python").needs).not.toContain("cut short");
  });

  it("leaves ⌘C to a field a person types in", () => {
    const element = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable }) as unknown as Element;
    expect(inField(element("INPUT"))).toBe(true);
    expect(inField(element("TEXTAREA"))).toBe(true);
    expect(inField(element("DIV", true))).toBe(true);
    expect(inField(element("BUTTON"))).toBe(false);
    expect(inField(null)).toBe(false);
  });

  it("names the files you give, and each input more than one run made", () => {
    expect(placeholderLines(CALLS)).toEqual(["IMAGE: a file you give", "MASK: this input could come from more than one run"]);
    expect(placeholderLines({ ...CALLS, placeholders: [], several: false })).toEqual([]);
  });

  it("copies to the clipboard, and says when it could not", async () => {
    const written: string[] = [];
    expect(await copied("code", { writeText: async (text: string) => void written.push(text) })).toBe(true);
    expect(written).toEqual(["code"]);
    expect(await copied("code", { writeText: () => Promise.reject(new Error("denied")) })).toBe(false);
    expect(await copied("code", undefined)).toBe(false);
  });
});
