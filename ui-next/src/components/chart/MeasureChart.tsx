// The measure chart (plan mU, task B4b; frame 07b, "Each measure × its usual"): hand-drawn
// SVG beside the picture it measured, row for row, each series on its own scale (./chart.ts)
// in the legend's colour, lines at 1×, 2× and 3×, 0 in the middle when a value is below it,
// and each worst spot a numbered gold marker with a dashed rule across picture and chart.
import { COPY } from "../../copy/glossary";
import { SERIES, SpotNumber } from "../Legend";
import { linePath, type Scaled, type WorstSpot } from "./chart";

export interface ChartProps {
  /** Every series, in the legend's order; `on` says which are drawn. */
  series: Scaled[];
  on: boolean[];
  span: { low: number; high: number };
  spots: WorstSpot[];
  /** The chart's size on screen: its height is the picture's beside it. */
  width: number;
  height: number;
}

export function Chart({ series, on, span, spots, width, height }: ChartProps) {
  const x = (value: number) => ((value - span.low) / (span.high - span.low)) * width;
  const rows = series[0]?.points.length ?? 0;
  const y = (row: number) => (rows <= 1 ? height / 2 : ((row + 0.5) / rows) * height);
  const lines = [1, 2, 3].flatMap((times) => (span.low < 0 ? [times, -times] : [times])).filter((times) => times > span.low && times < span.high);
  return (
    <svg class="chart" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={COPY.chart.title}>
      <rect class="chart__ground" x="0" y="0" width={width} height={height} />
      {lines.map((times) => (
        <line class="chart__times" x1={x(times)} x2={x(times)} y1="0" y2={height} key={times} data-times={times} />
      ))}
      <line class="chart__zero" x1={x(0)} x2={x(0)} y1="0" y2={height} />
      {series.map((one, index) =>
        on[index] ? <path class={`chart__line chart__line--${SERIES[index % SERIES.length]}`} d={linePath(one.points, span, width, height)} data-series={one.name} key={one.name} /> : null,
      )}
      {spots.map((spot) => (
        <line class="chart__spot" x1="0" x2={width} y1={y(spot.row)} y2={y(spot.row)} key={spot.number} data-spot={spot.number} />
      ))}
    </svg>
  );
}

/** The chart's head: its title, with how its lines read. */
export function ChartHead() {
  return (
    <div class="chart-head">
      <span class="chart-head__title">{COPY.chart.title}</span>
      <span class="chart-head__lines">{COPY.chart.lines}</span>
    </div>
  );
}

/** A worst spot's marker beside the picture: its number, at its row. */
export function SpotMarks({ spots, rows, height }: { spots: WorstSpot[]; rows: number; height: number }) {
  return (
    <span class="chart-marks" style={{ height: `${height}px` }} aria-hidden="true">
      {spots.map((spot) => (
        <span class="chart-marks__one" style={{ top: `${rows <= 1 ? 50 : ((spot.row + 0.5) / rows) * 100}%` }} key={spot.number}>
          <SpotNumber number={spot.number} />
        </span>
      ))}
    </span>
  );
}
