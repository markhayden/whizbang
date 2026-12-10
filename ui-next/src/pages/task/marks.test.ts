// The marks the form shows are the description's (plan mU, task B2a; O1-32): a mark the
// engine gives or takes away fails this until marks.ts says the same. The description is
// read from the repository; scripts/tests/test-ui.sh's copy of the two trees alone has none,
// and says so (WHIZBANG_UI_TREES_ALONE), so there only the lookup is held.
import { describe, expect, it } from "vitest";
import { file } from "../../test/files";
import { MARKS, markOf } from "./marks";

const DESCRIPTION = "../docs/reference/description.json";

describe("the marks of a form", () => {
  it.skipIf(process.env.WHIZBANG_UI_TREES_ALONE === "1")("are exactly the description's", () => {
    const description = JSON.parse(file(DESCRIPTION)) as { marks: Array<{ tool: string; mark: string }> };
    expect(Object.fromEntries(description.marks.map((one) => [one.tool, one.mark]))).toEqual(MARKS);
  });

  it("are looked up by the task's name alone", () => {
    expect(markOf("segment")).toBe("experimental");
    expect(markOf("source-fidelity")).toBe("unverified");
    expect(markOf("grow")).toBeUndefined();
    expect(markOf("constructor")).toBeUndefined();
  });
});
