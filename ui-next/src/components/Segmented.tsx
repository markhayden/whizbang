// The segmented switch (the v0.3 board, F; from 05a/05b's Use it): two to four views of one
// thing on a dark track, the one shown a raised pill whose mark is gold, mark and words side
// by side. Not for filters: a filter that narrows a list is a row of chips.
import type { ComponentChildren } from "preact";

export interface Segment {
  id: string;
  label: string;
  /** A mark drawn in currentColor, before the words. */
  mark?: ComponentChildren;
}

export function Segmented({ segments, current, label, onPick }: { segments: Segment[]; current: string; label: string; onPick?: (id: string) => void }) {
  return (
    <div class="segmented" role="group" aria-label={label}>
      {segments.map((segment) => (
        <button type="button" class={`segmented__one${segment.id === current ? " segmented__one--on" : ""}`} aria-pressed={segment.id === current} key={segment.id} onClick={() => onPick?.(segment.id)}>
          {segment.mark ? <span class="segmented__mark">{segment.mark}</span> : null}
          {segment.label}
        </button>
      ))}
    </div>
  );
}

/** Use it's two marks: out to whizbang, and code. */
export const MARKS = {
  whizbang: (
    <svg width="15" height="15" viewBox="0 0 18 18" aria-hidden="true">
      <rect x="1.5" y="4" width="7" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" />
      <path d="M10 9 H16 M13.5 6.5 L16 9 L13.5 11.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  ),
  code: (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M5.5 4 L1.5 8 L5.5 12 M10.5 4 L14.5 8 L10.5 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  ),
};
