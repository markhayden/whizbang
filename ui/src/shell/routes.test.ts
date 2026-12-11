// The hash routes: carried from ui/src/shell.test.ts, "the routes" (plan mU, task B1b).
import { describe, expect, it } from "vitest";
import { hrefOf, parseRoute } from "./routes";

describe("the routes", () => {
  it("reads each route of the hash", () => {
    expect(parseRoute("")).toEqual({ name: "home" });
    expect(parseRoute("#/")).toEqual({ name: "home" });
    const picture = `sha256:${"ab".repeat(32)}`;
    expect(parseRoute(`#/?picture=${picture}`)).toEqual({ name: "home", picture });
    expect(hrefOf({ name: "home", picture })).toBe(`#/?picture=${picture}`);
    expect(parseRoute("#/?picture=../etc")).toEqual({ name: "home" });
    expect(parseRoute("#/k/rascal")).toEqual({ name: "kit", kit: "rascal" });
    expect(parseRoute("#/k/rascal/remove_checked")).toEqual({ name: "kit", kit: "rascal", task: "remove_checked" });
    expect(parseRoute("#/run/r-8c21_x")).toEqual({ name: "run", id: "r-8c21_x" });
    expect(parseRoute("#/models")).toEqual({ name: "models" });
    // Where Models opens (task B8): a backend's recipient to approve, its row, the allowance.
    expect(parseRoute("#/models?approve=fill.remote-fill")).toEqual({ name: "models", focus: { kind: "approve", capability: "fill", backend: "remote-fill" } });
    expect(parseRoute("#/models?backend=segment.sam3")).toEqual({ name: "models", focus: { kind: "backend", capability: "segment", backend: "sam3" } });
    expect(parseRoute("#/models?allowance")).toEqual({ name: "models", focus: { kind: "allowance" } });
    for (const hash of ["#/models?approve=fill", "#/models?approve=Fill.x", "#/models?approve=a.b.c", "#/models?backend=%3Cimg%3E.x", "#/models?other=1"]) expect(parseRoute(hash)).toEqual({ name: "models" });
    expect(parseRoute("#/run/r-1/report")).toEqual({ name: "report", id: "r-1" });
    expect(parseRoute("#/record/remove_prompt")).toEqual({ name: "record", record: "remove_prompt" });
    const history = parseRoute("#/history?kit=rascal&result=pass");
    expect(history.name === "history" && history.query.get("result")).toBe("pass");
  });
  it("refuses what is not a route", () => {
    for (const hash of ["#/k/Rascal", "#/k/rascal/a/b", "#/run/a%20b", "#/run", "#/nowhere", "#/k/<img>", "#/k/%E0%A4%A", "#/run/%", "#/run/r-1/other", "#/record/View", "#/record/a/b"]) {
      expect(parseRoute(hash).name, hash).toBe("unknown");
    }
  });
  it("writes each route back as it reads", () => {
    for (const hash of ["#/", "#/k/rascal", "#/k/rascal/remove_checked", "#/run/r-1", "#/history", "#/history?kit=squint", "#/models", "#/models?approve=fill.remote-fill", "#/models?backend=segment.sam3", "#/models?allowance", "#/run/r-1/report", "#/record/view"]) {
      expect(hrefOf(parseRoute(hash))).toBe(hash);
    }
  });
});

