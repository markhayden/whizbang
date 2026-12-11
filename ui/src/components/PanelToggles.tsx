// The panel toggles in the top bar (the v0.3 board's "Panels"; frame 06b): the left panel and
// the right one, each pressed while it is open; `[`, `]` and ⌘\ do the same.
import { COPY } from "../copy/glossary";

function Mark({ side, open }: { side: "left" | "right"; open: boolean }) {
  return (
    <svg width="16" height="14" viewBox="0 0 16 14" aria-hidden="true" class={`toggles__mark${open ? " toggles__mark--open" : ""}`}>
      <rect x="1" y="1" width="14" height="12" rx="2" class="toggles__frame" />
      <rect x={side === "left" ? 1.6 : 10} y="1.6" width="4.4" height="10.8" rx="1" class="toggles__side" />
    </svg>
  );
}

export interface PanelTogglesProps {
  left: boolean;
  right: boolean;
  onLeft: () => void;
  onRight: () => void;
}

export function PanelToggles({ left, right, onLeft, onRight }: PanelTogglesProps) {
  return (
    <span class="toggles">
      <button type="button" class="toggles__button" aria-label={`${COPY.leftPanel} [`} aria-pressed={left} onClick={onLeft}>
        <Mark side="left" open={left} />
      </button>
      <button type="button" class="toggles__button" aria-label={`${COPY.rightPanel} ]`} aria-pressed={right} onClick={onRight}>
        <Mark side="right" open={right} />
      </button>
    </span>
  );
}
