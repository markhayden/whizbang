// The measure chart's scale (plan mU, task B4b; frame 07b): each series against its own
// 95th percentile, or its largest when that is 0, an all-zero series flat, signs kept, gaps
// where a row has no value, the worst spots, and the key's words.
import { describe, expect, it } from "vitest";
import { COPY } from "../../copy/glossary";
import { figure, linePath, percentile, scaleSeries, scaleWords, spanOf, worstSpots, type SeriesData } from "./chart";

function series(name: string, values: Array<number | null>, rows = values.map((_, at) => at)): SeriesData {
  return { type: "series", id: "s", name, unit: "ratio", channels: 1, rows, values: values.map((one) => [one]), on: { image: "i", width: 8, height: values.length, projection: "flat" } };
}

describe("the measure chart", () => {
  it("draws an all-zero series flat at 0, says so, and finds no worst spot in it", () => {
    const flat = scaleSeries(series("drift", [0, 0, 0, 0]), 4);
    expect(flat.kind).toBe("zero");
    expect(flat.points).toEqual([0, 0, 0, 0]);
    expect(linePath(flat.points, spanOf([flat]), 90, 40)).toBe("M0 5 L0 15 L0 25 L0 35");
    expect(worstSpots([flat])).toEqual([]);
    expect(scaleWords(flat)).toBe(COPY.chart.zero);
  });

  it("measures one spike among zeros against its largest, says so in the key, and makes it the worst spot", () => {
    const values = new Array(40).fill(0);
    values[17] = 26.8;
    const spike = scaleSeries(series("continuity", values), 40);
    expect(spike.kind).toBe("largest");
    expect(spike.scale).toBe(26.8);
    expect(spike.points[17]).toBe(1);
    expect(scaleWords(spike)).toBe("1× = its largest, 26.8: most rows are 0");
    // A spike at 1× is its own reference, not past it: no worst spot.
    expect(worstSpots([spike])).toEqual([]);
    const usual = scaleSeries(series("tone_step", [...new Array(39).fill(0.4), 20]), 40);
    expect(usual.kind).toBe("usual");
    expect(usual.scale).toBe(0.4);
    expect(scaleWords(usual)).toBe("1× = 0.4, its usual");
    expect(worstSpots([spike, usual])).toEqual([{ number: 1, row: 39, series: "tone_step", times: 50, value: 20 }]);
  });

  it("keeps a negative series' sign, and puts 0 in the middle when any shown value is below it", () => {
    const signed = scaleSeries(series("drift", [-1, -2, -4, 1]), 4);
    expect(signed.scale).toBe(4);
    expect(signed.points).toEqual([-0.25, -0.5, -1, 0.25]);
    expect(signed.worst).toEqual({ value: -4, row: 2 });
    expect(spanOf([signed])).toEqual({ low: -3, high: 3 });
    expect(linePath(signed.points, spanOf([signed]), 60, 40)).toBe("M27.5 5 L25 15 L20 25 L32.5 35");
    expect(spanOf([scaleSeries(series("x", [1, 2]), 2)])).toEqual({ low: 0, high: 3 });
  });

  it("leaves a gap at a row without a value: one missing from the rows, or one with no number", () => {
    const gappy = scaleSeries(series("edges", [1, 1, null, 1, 1], [0, 1, 2, 4, 5]), 6);
    expect(gappy.points).toEqual([1, 1, null, null, 1, 1]);
    expect(linePath(gappy.points, { low: 0, high: 3 }, 30, 60)).toBe("M10 5 L10 15 M10 45 L10 55");
    expect(scaleSeries(series("x", [null, null]), 2).kind).toBe("empty");
    expect(scaleWords(scaleSeries(series("x", [null, null]), 2))).toBe(COPY.chart.empty);
  });

  it("finds the worst spots past their usual, worst first, apart, and names the spot and the percentile", () => {
    const values = new Array(100).fill(1);
    values[10] = 9;
    values[12] = 8;
    values[60] = -5;
    values[90] = 3;
    const one = scaleSeries(series("tone_step", values), 100);
    expect(worstSpots([one], 3, 8).map((spot) => [spot.number, spot.row, spot.times])).toEqual([[1, 10, 9], [2, 60, -5], [3, 90, 3]]);
    expect(percentile([5, 1, 4, 2, 3], 0.95)).toBe(5);
    expect(percentile([5, 1, 4, 2, 3], 0.5)).toBe(3);
    expect([figure(26.81), figure(0.4), figure(-4), figure(0.0123), figure(1234.4)]).toEqual(["26.8", "0.4", "-4", "0.012", "1234"]);
  });
});
