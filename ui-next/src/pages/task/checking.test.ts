// Checking's forms (frame D1.9; plan mU, task B2a; O1-26, 27, 28): each use case's job, built
// from the pictures given for its roles, as the shorthand builds it; never typed.
import { describe, expect, it } from "vitest";
import type { Task } from "../../api/types";
import { checkingCall, detailsFor, fieldsFor, jobOf, unfilledChecking, useCasesOf, USE_CASES } from "./checking";

const [C, S, R1, R2] = ["11", "22", "33", "44"].map((byte) => `sha256:${byte.repeat(32)}`) as [string, string, string, string];
const CHECK: Task = {
  name: "check",
  kit: "squint",
  kind: "recipe",
  fields: [
    { name: "images", kind: "pictures", artifact: "image", required: true, count: { min: 1, max: 10 } },
    { name: "tools", kind: "text", default: "view" },
    { name: "judge", kind: "backend", capability: "judge" },
    { name: "use_case", kind: "text", default: "general" },
    { name: "job", kind: "text" },
    { name: "details", kind: "choice", choices: ["none", "first"] },
    { name: "detail", kind: "text" },
  ],
};
const DETAILS: Task = { ...CHECK, name: "details", kind: "primitive", fields: CHECK.fields!.filter((field) => field.name !== "tools" && field.name !== "judge") };

describe("checking's forms", () => {
  it("builds each use case's job from the pictures of its roles, in the shorthand's order", () => {
    const values = { candidate: C, source: S, references: [R1, R2], brief: " A kitchen. ", judge: "cloud-judge", job: "typed", use_case: "x" };
    const asked: Record<string, unknown> = {};
    for (const useCase of USE_CASES) asked[useCase] = checkingCall(CHECK, { useCase, details: [] }, values);
    const job = (useCase: string) => JSON.parse(String((asked[useCase] as { job: string }).job));
    expect(job("source-fidelity")).toEqual({ contract: "job/1", use_case: "source-fidelity", brief: "A kitchen.", requirements: [], images: [{ id: "candidate", role: "candidate", label: null }, { id: "source", role: "source", label: null }] });
    expect((asked["source-fidelity"] as { images: string[] }).images).toEqual([C, S]);
    expect(job("reference-consistency").images.map((one: { id: string }) => one.id)).toEqual(["candidate", "reference-1", "reference-2"]);
    expect((asked["product-fidelity"] as { images: string[] }).images).toEqual([C, R1, R2]);
    expect(job("reality-checks").images).toHaveLength(1);
    expect(job("brief-compliance").brief).toBe("A kitchen.");
    // The judge is sent as the form gives it; what was typed into job and use_case never is.
    expect(asked["reality-checks"]).toMatchObject({ judge: "cloud-judge", use_case: "reality-checks", images: [C] });
    expect(jobOf("reality-checks", false, 0, null)).toBe('{"contract":"job/1","use_case":"reality-checks","brief":null,"requirements":[],"images":[{"id":"candidate","role":"candidate","label":null}]}');
  });

  it("picks the use case from a list, general first for check, and asks only for the pictures it takes", () => {
    expect(useCasesOf(CHECK)).toEqual(["general", ...USE_CASES]);
    expect(useCasesOf(DETAILS)).toEqual([...USE_CASES]);
    expect(Object.keys(fieldsFor("source-fidelity", CHECK))).toEqual(["candidate", "source", "brief"]);
    expect(Object.keys(fieldsFor("reality-checks", CHECK))).toEqual(["candidate", "brief"]);
    expect(Object.keys(fieldsFor("general", CHECK))).toEqual(["images"]);
    expect(unfilledChecking({ useCase: "brief-compliance", details: [] }, CHECK, { candidate: C })).toEqual(["What should be true"]);
    expect(unfilledChecking({ useCase: "reference-consistency", details: [] }, CHECK, { candidate: C })).toEqual(["References"]);
    // general sends the pictures as they are, with no job.
    expect(checkingCall(CHECK, { useCase: "general", details: [] }, { images: [C, S], judge: "j" })).toEqual({ judge: "j", use_case: "general", images: [C, S] });
  });

  it("offers what is measured first as a checkbox each, by use case, and sends only what is ticked", () => {
    expect(detailsFor("source-fidelity")).toEqual(["align", "change_map", "edge_similarity"]);
    expect(detailsFor("reality-checks")).toEqual(["tiles"]);
    expect(detailsFor("brief-compliance")).toEqual(["align", "change_map", "edge_similarity", "tiles"]);
    expect(detailsFor("general")).toEqual([]);
    const values = { candidate: C, source: S };
    expect(checkingCall(CHECK, { useCase: "source-fidelity", details: ["align", "tiles"] }, values)).toMatchObject({ details: "first", detail: "align" });
    expect(checkingCall(CHECK, { useCase: "source-fidelity", details: [] }, values)).not.toHaveProperty("details");
    // details, the tool, measures nothing unless something is ticked, and says so.
    expect(checkingCall(DETAILS, { useCase: "source-fidelity", details: [] }, values)).toMatchObject({ details: "none" });
  });
});
