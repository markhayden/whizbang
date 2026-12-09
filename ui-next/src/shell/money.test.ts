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

  it("shows a reservation a dead process left as held, as the reopened store's books give it, and none of it in the new allowance after the owner's reset", () => {
    // The books of a store reopened after the crash: nothing charged, the reservation held.
    const reopened = books(0.05, 0, 0.05);
    expect(meterOf(reopened).counted).toBe("$0.05");
    expect(line(reopened, "Held")).toBe("$0.05");
    expect(line(reopened, "Charged")).toBe("$0.00");
    // After the owner's reset, the new epoch's books hold none of it.
    const reset = books(0, 0, 0, 0, { epoch: 2, allowance: 20, left: 20 });
    const meter = meterOf(reset);
    expect([meter.counted, meter.of, meter.share]).toEqual(["$0.00", "of $20", 0]);
    expect(line(reset, "Held")).toBe("$0.00");
  });

  it("says at least when the books can only bound what is counted, of what is counted and of its parts", () => {
    const answer = { ...books(0.37, 0.33, 0.04, 0.007), counted: { exactly: false, sum: sum(0.37) } };
    const meter = meterOf(answer);
    expect(meter.counted).toBe("at least $0.37");
    expect(meter.label).toBe("at least $0.37 of $10");
    expect(meter.lines.map((one) => one.amount)).toEqual(["at least $0.37", "at least $0.33", "at least $0.04", "at least $0.007"]);
  });

  it("says a sum that stopped at the largest number as more than can be counted, never as a number, and fills the bar", () => {
    const stopped = { usd: 18446744073709.55, stopped: true };
    const answer = { ...books(0, 0, 0), counted: { exactly: true, sum: stopped }, charged: stopped };
    const meter = meterOf(answer);
    expect(meter.counted).toBe("more than can be counted");
    expect(line(answer, "Charged")).toBe("more than can be counted");
    expect(line(answer, "Held")).toBe("$0.00");
    expect(meter.share).toBe(1);
    const bounded = { ...answer, counted: { exactly: false, sum: stopped } };
    expect(meterOf(bounded).counted).toBe("more than can be counted");
    expect(line(bounded, "Held")).toBe("at least $0.00");
  });

  it("says when the store has no allowance, and fills the bar no further than full", () => {
    expect(meterOf(books(0, 0, 0, 0, { epoch: 0, allowance: null })).of).toBe("no allowance");
    expect(meterOf(books(12, 12, 0)).share).toBe(1);
  });

  it("writes an amount as the command line does: cents, and the digits after them only where they are not nothing", () => {
    expect(amount(0.37)).toBe("$0.37");
    expect(amount(0.007)).toBe("$0.007");
    expect(amount(0.0996)).toBe("$0.0996");
    expect(amount(0.000001)).toBe("$0.000001");
    expect(amount(0.0004)).toBe("$0.0004");
    expect(amount(4)).toBe("$4.00");
    expect(amount(12.345678)).toBe("$12.345678");
    expect(amount(0)).toBe("$0.00");
    expect(amount(100, true)).toBe("$100");
    expect(amount(12.5, true)).toBe("$12.50");
    expect(amount(Number.NaN)).toBe("$—");
    expect(amount(-1)).toBe("$—");
  });
});
