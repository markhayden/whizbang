// The spend meter as the books give it (plan mU, task B1c; spec section 5, "Money"): counted
// of the allowance, charged and held under it adding up to it, unresolved beside them and
// never added, and "at least" when the books can only bound it.
import { describe, expect, it } from "vitest";
import { amount, meterOf, type SpendAnswer } from "./money";

const sum = (usd: number) => ({ usd });
function books(counted: number, charged: number, held: number, unresolved = 0, more: Partial<SpendAnswer> = {}): SpendAnswer {
  return { epoch: 1, allowance: 10, counted: { exactly: true, sum: sum(counted) }, charged: sum(charged), held: sum(held), unresolved: sum(unresolved), left: 10 - counted, ...more };
}
const line = (answer: SpendAnswer, label: string) => meterOf(answer).lines.find((one) => one.label === label)?.amount;

describe("money", () => {
  it("says a finished call's charge, counted of the allowance", () => {
    const meter = meterOf(books(0.04, 0.04, 0));
    expect([meter.counted, meter.of]).toEqual(["$0.04", "of $10"]);
    expect(line(books(0.04, 0.04, 0), "Charged")).toBe("$0.04");
    expect(line(books(0.04, 0.04, 0), "Held")).toBe("$0.00");
    expect(meter.share).toBeCloseTo(0.004);
    expect(meter.label).toBe("$0.04 of $10");
  });

  it("says a running reservation partly settled: charged and held add up to what is counted", () => {
    const answer = books(0.14, 0.046, 0.094);
    expect(meterOf(answer).counted).toBe("$0.14");
    expect(line(answer, "Charged")).toBe("$0.046");
    expect(line(answer, "Held")).toBe("$0.094");
  });

  it("says unresolved beside charged and held, never added: charged 4, outstanding 3, unresolved 7", () => {
    const answer = books(7, 4, 3, 7);
    const meter = meterOf(answer);
    expect(meter.counted).toBe("$7.00");
    expect(meter.lines.map((one) => `${one.label} ${one.amount}`)).toEqual(["Counted $7.00", "Charged $4.00", "Held $3.00", "Unresolved $7.00"]);
    expect(meter.lines[3]!.note).toBe("beside, not added");
  });

  it("keeps a dead process's reservation held after the store is reopened, and outside the new allowance after the owner's reset", () => {
    const before = books(0.05, 0, 0.05);
    const reopened = books(0.05, 0, 0.05);
    expect(line(before, "Held")).toBe("$0.05");
    expect(meterOf(reopened)).toEqual(meterOf(before));
    const reset = books(0, 0, 0, 0, { epoch: 2, allowance: 20, left: 20 });
    const meter = meterOf(reset);
    expect([meter.counted, meter.of, meter.share]).toEqual(["$0.00", "of $20", 0]);
    expect(line(reset, "Held")).toBe("$0.00");
  });

  it("says at least when the books can only bound what is counted", () => {
    const answer = { ...books(0.37, 0.33, 0.04), counted: { exactly: false, sum: sum(0.37) } };
    expect(meterOf(answer).counted).toBe("at least $0.37");
    expect(meterOf(answer).label).toBe("at least $0.37 of $10");
  });

  it("says when the store has no allowance, and fills the bar no further than full", () => {
    expect(meterOf(books(0, 0, 0, 0, { epoch: 0, allowance: null })).of).toBe("no allowance");
    expect(meterOf(books(12, 12, 0)).share).toBe(1);
  });

  it("writes cents, tenths of a cent when there are any, and a whole allowance bare", () => {
    expect(amount(0.37)).toBe("$0.37");
    expect(amount(0.007)).toBe("$0.007");
    expect(amount(100, true)).toBe("$100");
    expect(amount(12.5, true)).toBe("$12.50");
    expect(amount(Number.NaN)).toBe("$—");
  });
});
