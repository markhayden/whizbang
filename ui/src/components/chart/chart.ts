// The measure chart's arithmetic (plan mU, task B4b; frame 07b, "one chart, × its usual"):
// each series against its own scale, the 95th percentile of its absolute values over the rows
// that have one, or its largest when that is 0 (said in the key), an all-zero series flat and
// said; a value keeps its sign; a row without a value is a gap; and the worst spots, the rows
// furthest from 0 on that scale. It reads the series as H1's data route serves it and draws
// nothing; ./MeasureChart.tsx draws it.
import { COPY } from "../../copy/glossary";

/** A series as `GET /api/artifacts/{id}/data` serves it (`play_data::series_json`). */
export interface SeriesData {
  type: "series";
  id: string;
  name: string;
  unit: string;
  channels: number;
  /** The image's row of each entry, in order. */
  rows: number[];
  /** One list of the channels' values a row. */
  values: Array<Array<number | null>>;
  on: { image: string; width: number; height: number; projection: string };
}

/** What a series is measured against. */
export type ScaleKind = "usual" | "largest" | "zero" | "empty";

export interface Scaled {
  name: string;
  unit: string;
  /** The value that is 1× on the chart. */
  scale: number;
  kind: ScaleKind;
  /** Each row of the image, its value over the scale, or null where it has none. */
  points: Array<number | null>;
  /** The series' own values, by row, as the record holds them. */
  raw: Array<number | null>;
  /** Its typical value (the scale's) and its value furthest from 0, with that row. */
  typical: number;
  worst: { value: number; row: number } | null;
}

/** The nearest-rank percentile of some values, which are not all empty. */
export function percentile(values: number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const at = Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1));
  return sorted[at]!;
}

/** A series read row by row on its image's height, one channel of it (the first by default). */
export function scaleSeries(series: SeriesData, height: number, channel = 0): Scaled {
  const raw: Array<number | null> = new Array(Math.max(0, height)).fill(null);
  series.rows.forEach((row, at) => {
    const value = series.values[at]?.[channel];
    if (Number.isInteger(row) && row >= 0 && row < height && typeof value === "number" && Number.isFinite(value)) raw[row] = value;
  });
  const sizes = raw.filter((one): one is number => one !== null).map(Math.abs);
  let kind: ScaleKind = "usual";
  let scale = 0;
  if (sizes.length === 0) kind = "empty";
  else {
    scale = percentile(sizes, 0.95);
    if (scale === 0) {
      scale = Math.max(...sizes);
      kind = scale === 0 ? "zero" : "largest";
    }
  }
  const points = raw.map((value) => (value === null ? null : scale > 0 ? value / scale : 0));
  let worst: Scaled["worst"] = null;
  raw.forEach((value, row) => {
    if (value !== null && (worst === null || Math.abs(value) > Math.abs(worst.value))) worst = { value, row };
  });
  return { name: series.name, unit: series.unit, scale, kind, points, raw, typical: kind === "usual" ? scale : 0, worst };
}

/** The chart's span across: from 0 (or the same distance below 0, when any shown value is negative) to at least 3×. */
export function spanOf(shown: Scaled[]): { low: number; high: number } {
  let most = 3;
  let negative = false;
  for (const one of shown) {
    for (const point of one.points) {
      if (point === null) continue;
      if (point < 0) negative = true;
      most = Math.max(most, Math.abs(point));
    }
  }
  const high = Math.min(Math.ceil(most), 12);
  return { low: negative ? -high : 0, high };
}

/**
 * A series' line on a chart `width` across and `height` down, its rows top to bottom and its
 * values across: one path piece a run of rows with values, so a row without one is a gap; a
 * value past the span is drawn at its edge.
 */
export function linePath(points: Array<number | null>, span: { low: number; high: number }, width: number, height: number): string {
  const rows = points.length;
  if (rows === 0) return "";
  const x = (value: number) => ((Math.min(span.high, Math.max(span.low, value)) - span.low) / (span.high - span.low)) * width;
  const y = (row: number) => (rows === 1 ? height / 2 : ((row + 0.5) / rows) * height);
  const round = (value: number) => Math.round(value * 10) / 10;
  const parts: string[] = [];
  let open = false;
  points.forEach((point, row) => {
    if (point === null) {
      open = false;
      return;
    }
    parts.push(`${open ? "L" : "M"}${round(x(point))} ${round(y(row))}`);
    open = true;
  });
  return parts.join(" ");
}

export interface WorstSpot {
  number: number;
  row: number;
  /** The series whose value there is furthest from 0 on its scale, and that value. */
  series: string;
  times: number;
  value: number;
}

/**
 * The worst spots of the shown series: the rows furthest from 0 on their own scales, worst
 * first, at most `most`, no two closer than `apart` rows, and only where a series is past its
 * usual (over 1×); an all-zero series has none.
 */
export function worstSpots(shown: Scaled[], most = 3, apart = 8): WorstSpot[] {
  const candidates: WorstSpot[] = [];
  for (const one of shown) {
    if (one.kind === "zero" || one.kind === "empty") continue;
    one.points.forEach((point, row) => {
      if (point !== null && Math.abs(point) > 1) candidates.push({ number: 0, row, series: one.name, times: point, value: one.raw[row]! });
    });
  }
  candidates.sort((a, b) => Math.abs(b.times) - Math.abs(a.times) || a.row - b.row);
  const spots: WorstSpot[] = [];
  for (const candidate of candidates) {
    if (spots.length >= most) break;
    if (spots.some((spot) => Math.abs(spot.row - candidate.row) < apart)) continue;
    spots.push({ ...candidate, number: spots.length + 1 });
  }
  return spots;
}

/** A number as the chart's key says it: at most three significant figures, its sign kept. */
export function figure(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (value === 0) return "0";
  const size = Math.abs(value);
  const text = size >= 100 ? value.toFixed(0) : size >= 10 ? value.toFixed(1) : size >= 1 ? value.toFixed(2) : Number(value.toPrecision(2)).toString();
  return text.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** What a series' key says of its scale. */
export function scaleWords(one: Scaled): string {
  if (one.kind === "empty") return COPY.chart.empty;
  if (one.kind === "zero") return COPY.chart.zero;
  if (one.kind === "largest") return COPY.chart.largest(figure(one.scale));
  return COPY.chart.usual(figure(one.scale));
}
