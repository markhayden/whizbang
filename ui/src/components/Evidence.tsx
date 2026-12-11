// Evidence (the v0.3 board, B; O1-24, 55–58, 80): the number beside its proof. A measure's
// row says it in plain words with its value, a bar against the tool's own threshold, and
// the threshold and the code name in small; one that is off is washed in gold. A chart is
// aligned to the picture's rows, with the threshold dashed and each worst spot numbered;
// the worst spots are close-ups numbered alike, the worst first. Facts are a table whose
// values say their unit in words, each with a chip against the tool's threshold. A tool's
// blind spot is said beside what it measured.
import { COPY } from "../copy/glossary";
import { Thumb } from "./Thumb";

const pct = (share: number) => `${Math.round(Math.min(1, Math.max(0, share)) * 1000) / 10}%`;

export interface MeasureBarProps {
  name: string;
  /** "0.94", "4.8 ΔL". */
  value: string;
  /** How far along the bar the value is, 0 to 1, and where the threshold is. */
  share: number;
  threshold: number;
  /** "Fine: above 0.80. continuity · ratio". */
  note: string;
  off?: boolean;
}

export function MeasureBar({ name, value, share, threshold, note, off }: MeasureBarProps) {
  return (
    <div class={`measure${off ? " measure--off" : ""}`}>
      <div class="measure__head">
        <span class="measure__name">{name}</span>
        <span class="measure__value">{value}</span>
      </div>
      <span class="measure__bar" role="meter" aria-label={name} aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100} aria-valuetext={value}>
        <span class="measure__fill" style={{ width: pct(share) }} />
        <span class="measure__threshold" style={{ left: pct(threshold) }} />
      </span>
      <span class="measure__note">{note}</span>
    </div>
  );
}

export interface RowChartProps {
  title: string;
  /** One value a row band, top to bottom. */
  values: number[];
  /** The value at the chart's top. */
  max: number;
  threshold: number;
  /** Worst spots, by the index of their band. */
  spots: Array<{ number: number; at: number }>;
  rows: number;
}

/** The chart's line, a point a band, at the chart's width and height. */
export function chartPath(values: number[], max: number, width: number, height: number): string {
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  return values.map((value, index) => `${index ? "L" : "M"}${Math.round(index * step * 10) / 10} ${Math.round((height - (Math.min(value, max) / max) * height) * 10) / 10}`).join(" ");
}

export function RowChart({ title, values, max, threshold, spots, rows }: RowChartProps) {
  const width = 388;
  const height = 90;
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const y = (value: number) => height - (Math.min(value, max) / max) * height;
  return (
    <figure class="row-chart">
      <figcaption class="row-chart__title">{title}</figcaption>
      <svg class="row-chart__svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title}>
        <line class="row-chart__threshold" x1="0" x2={width} y1={y(threshold)} y2={y(threshold)} />
        {spots.map((spot) => (
          <rect class="row-chart__band" x={spot.at * step - 12} y="0" width="24" height={height} key={`b${spot.number}`} />
        ))}
        <path class="row-chart__line" d={chartPath(values, max, width, height)} />
        {spots.map((spot) => (
          <g key={`s${spot.number}`}>
            <circle class={`row-chart__spot${spot.number === 1 ? " row-chart__spot--worst" : ""}`} cx={spot.at * step} cy={Math.max(7, y(values[spot.at] ?? 0))} r="7" />
            <text class="row-chart__spot-number" x={spot.at * step} y={Math.max(7, y(values[spot.at] ?? 0)) + 3}>
              {spot.number}
            </text>
          </g>
        ))}
      </svg>
      <div class="row-chart__axis">
        <span>{COPY.evidence.top}</span>
        <span>{COPY.evidence.threshold(String(threshold.toFixed(1)))}</span>
        <span>{COPY.evidence.row(rows - 1)}</span>
      </div>
    </figure>
  );
}

export interface Spot {
  number: number;
  /** "rows 120–180 · 4.8". */
  line: string;
  src?: string;
}

export function WorstSpots({ spots }: { spots: Spot[] }) {
  return (
    <div class="spots">
      <span class="spots__title">{COPY.evidence.worst}</span>
      <ol class="spots__list">
        {spots.map((spot) => (
          <li class={`spots__spot${spot.number === 1 ? " spots__spot--worst" : ""}`} key={spot.number}>
            <span class="spots__picture">
              <Thumb size="step" src={spot.src} />
              <span class="spots__number">{spot.number}</span>
            </span>
            <span class="spots__line">{spot.line}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export interface Fact {
  label: string;
  /** "144 px right". */
  value: string;
  /** The chip against the tool's threshold. */
  size: "fine" | "large";
}

export function FactTable({ facts }: { facts: Fact[] }) {
  return (
    <table class="facts">
      <tbody>
        {facts.map((fact) => (
          <tr class="facts__row" key={fact.label}>
            <th class="facts__label" scope="row">
              {fact.label}
            </th>
            <td class="facts__value">
              {fact.value}
              <span class={`facts__chip facts__chip--${fact.size}`}>{COPY.evidence.size[fact.size]}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function BlindSpot({ said }: { said: string }) {
  return (
    <p class="blind-spot">
      <span class="blind-spot__word">{COPY.evidence.blindSpot}</span>
      <span>{said}</span>
    </p>
  );
}
