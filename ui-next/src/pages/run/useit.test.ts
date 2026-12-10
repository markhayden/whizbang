// Use it › In whizbang (frame 05a; O1-81; plan mU, task B3): the suggested first, ready
// before those that still need something, at most three; the rest by kit and title, never
// interleaved; each saying what it still needs; narrowed by the words typed.
import { describe, expect, it } from "vitest";
import type { OpenDraft } from "../../api/resume";
import type { Hello } from "../../api/types";
import { destinationsOf, needsOf } from "./useit";

const HELLO: Hello = {
  version: "1",
  kits: [
    {
      id: "rascal",
      tasks: [
        { name: "remove", title: "Remove at a place", fields: [{ name: "image", kind: "picture", required: true }, { name: "location", kind: "artifact", label: "Where", required: true }] },
        { name: "protect", title: "Protect a first edit", fields: [{ name: "image", kind: "picture", required: true }, { name: "mask", kind: "artifact", required: true }] },
        { name: "seam", title: "Heal a panorama seam", fields: [{ name: "image", kind: "picture", required: true }] },
      ],
    },
    {
      id: "squint",
      tasks: [
        { name: "source-fidelity", title: "Check an edit", fields: [{ name: "candidate", kind: "picture", required: true }, { name: "brief", kind: "text", required: true }] },
        { name: "product-fidelity", title: "Check a product shot", fields: [{ name: "candidate", kind: "picture", required: true }] },
      ],
    },
  ],
};

const draft = (task: string, kit: string, values: Record<string, unknown>, extra: Partial<OpenDraft> = {}): OpenDraft => ({ task, kit, title: task, values, from: Object.keys(values), ...extra });

describe("use it in whizbang", () => {
  it("lists the suggested first, ready before what still needs something, and the rest by kit and title", () => {
    const drafts = [
      draft("product-fidelity", "squint", {}),
      draft("remove", "rascal", { image: "sha256:a" }),
      draft("seam", "rascal", { image: "sha256:a" }),
      draft("protect", "rascal", { image: "sha256:a", mask: "sha256:m" }),
      draft("source-fidelity", "squint", { candidate: "sha256:a" }, { job_of: "r-1" }),
    ];
    const { suggested, others } = destinationsOf(drafts, HELLO);
    expect(suggested.map((one) => [one.task?.title, one.needs])).toEqual([
      ["Protect a first edit", null],
      ["Check an edit", null],
      ["Heal a panorama seam", null],
    ]);
    expect(others.map((one) => [one.task?.title, one.needs])).toEqual([
      ["Remove at a place", "needs where"],
      ["Check a product shot", "needs candidate"],
    ]);
  });

  it("says what a draft still needs, a check's brief being its job's", () => {
    expect(needsOf(draft("source-fidelity", "squint", { candidate: "sha256:a" }), HELLO.kits![1]!.tasks![0])).toBe("needs brief");
    expect(needsOf(draft("source-fidelity", "squint", { candidate: "sha256:a" }, { job_of: "r-1" }), HELLO.kits![1]!.tasks![0])).toBeNull();
    expect(needsOf(draft("seam", "rascal", { image: [] }), HELLO.kits![0]!.tasks![2])).toBe("needs image");
  });

  it("narrows to the words typed", () => {
    const { suggested, others } = destinationsOf([draft("seam", "rascal", { image: "sha256:a" }), draft("remove", "rascal", { image: "sha256:a" })], HELLO, "SEAM");
    expect([...suggested, ...others].map((one) => one.draft.task)).toEqual(["seam"]);
  });
});
