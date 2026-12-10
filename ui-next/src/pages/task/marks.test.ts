// The marks the form shows are the description's (plan mU, task B2a; O1-32): a mark the
// engine gives or takes away fails this until marks.ts says the same.
import { describe, expect, it } from "vitest";
import { file } from "../../test/files";
import { MARKS, markOf } from "./marks";

describe("the marks of a form", () => {
  it("are exactly the description's", () => {
    const description = JSON.parse(file("../docs/reference/description.json")) as { marks: Array<{ tool: string; mark: string }> };
    expect(Object.fromEntries(description.marks.map((one) => [one.tool, one.mark]))).toEqual(MARKS);
    expect(markOf("segment")).toBe("experimental");
    expect(markOf("grow")).toBeUndefined();
    expect(markOf("constructor")).toBeUndefined();
  });
});
