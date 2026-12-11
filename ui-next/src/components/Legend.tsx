// The legend that is also the chart's filter (the v0.3 board, B): each series row is its
// colour and its on/off, its name with its (i), its typical and worst numbers, and the
// number of its worst spot. Off, a row's words fade and its box is an outline; a measure
// with no chart has no box and says so. Series colours are cyan, orange, violet and green;
// gold is kept for spots, which are numbered alike on the picture, the chart and the list.
import { COPY } from "../copy/glossary";
import { InfoTip } from "./InfoTip";
import { Thumb } from "./Thumb";

export const SERIES = ["volt", "copper", "unsure", "pass"] as const;

/** Each seam measure's (i), by its glossary term, written out so the glossary test reads it. */
const TIPS = {
  continuity: <InfoTip term="continuity" />,
  "tone step": <InfoTip term="tone step" />,
  edges: <InfoTip term="edges" />,
  texture: <InfoTip term="texture" />,
  drift: <InfoTip term="drift" />,
} as const;

export interface Series {
  name: string;
  /** The glossary's term for the (i), when it has one. */
  term?: keyof typeof TIPS;
  typical: string;
  worst: string;
  on: boolean;
  /** No chart: the row shows its numbers only. */
  noChart?: boolean;
  spot?: number;
}

export function SpotNumber({ number }: { number: number }) {
  return <span class="spot-number">{number}</span>;
}

/** The (i) of a measure's code name, when the glossary has a term for it. */
export function termOf(name: string): Series["term"] {
  const term = ({ continuity: "continuity", tone_step: "tone step", tone_step_dl: "tone step", "tone_step.dL": "tone step", transition: "edges", texture_match: "texture", drift: "drift" } as const)[name as "continuity"];
  return term;
}

export function Legend({ series, onToggle }: { series: Series[]; onToggle?: (name: string) => void }) {
  return (
    <div class="legend">
      <div class="legend__head">
        <span>{COPY.evidence.showOnChart}</span>
        <span>{COPY.evidence.typicalWorst}</span>
      </div>
      {series.map((one, index) => (
        <div class={`legend__row${one.on ? "" : " legend__row--off"}`} key={one.name}>
          {one.noChart ? (
            <span class="legend__box legend__box--none" />
          ) : (
            <input type="checkbox" class={`legend__box legend__box--${SERIES[index % SERIES.length]}`} checked={one.on} aria-label={one.name} onChange={() => onToggle?.(one.name)} />
          )}
          <span class="legend__name">
            {one.name}
            {one.noChart ? <span class="legend__no-chart"> {COPY.evidence.noChart}</span> : null}
          </span>
          {one.term ? TIPS[one.term] : <span />}
          <span class="legend__typical">{one.typical}</span>
          <span class="legend__worst">{one.worst}</span>
          <span class="legend__spot">{one.spot !== undefined ? <SpotNumber number={one.spot} /> : null}</span>
        </div>
      ))}
    </div>
  );
}

export function SpotCard({ number, title, row, said, src }: { number: number; title: string; row: number; said: string; src?: string }) {
  return (
    <section class="spot-card" aria-label={title}>
      <div class="spot-card__head">
        <SpotNumber number={number} />
        <span class="spot-card__title">{title}</span>
        <span class="spot-card__row">{COPY.evidence.row(row)}</span>
      </div>
      <Thumb size="step" src={src} />
      <p class="spot-card__said">{said}</p>
    </section>
  );
}

/** A spot's marker across the picture and every chart at its row: its number and a dashed rule. */
export function SpotMarker({ number }: { number: number }) {
  return (
    <span class="spot-marker">
      <SpotNumber number={number} />
      <span class="spot-marker__rule" />
    </span>
  );
}
