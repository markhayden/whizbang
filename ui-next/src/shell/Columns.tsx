// The page of three columns (the v0.3 board's "Page template" and "Panels"; frames 01–07b,
// 06b): a side panel on each side of the main column, which never move during a run. Each
// panel is open at its width or shut to a 44 px rail that keeps its page's mark and title;
// its edge drags (below its least width it snaps to the rail) and a double-click puts back
// its first width; the arrow keys move a focused edge. The rules are src/shell/panels.ts.
import type { ComponentChildren } from "preact";
import { COPY } from "../copy/glossary";
import { dragTo, resetOf, RULES, shown, type Panel, type Side } from "./panels";

export interface SidePanel {
  /** What it holds when open. */
  content: ComponentChildren;
  /** What its rail keeps when shut: a mark and the vertical title, as the page draws them. */
  rail: ComponentChildren;
  /** The panel's name, said by its rail's button and its edge. */
  title: string;
}

export interface ColumnsProps {
  left?: SidePanel;
  main: ComponentChildren;
  right?: SidePanel;
  panels: Record<Side, Panel>;
  onPanels: (side: Side, panel: Panel) => void;
}

function Edge({ side, panel, onPanel, title }: { side: Side; panel: Panel; onPanel: (panel: Panel) => void; title: string }) {
  const start = (event: PointerEvent) => {
    event.preventDefault();
    const handle = event.currentTarget as HTMLElement;
    const column = handle.parentElement;
    if (!column) return;
    const box = column.getBoundingClientRect();
    const move = (moved: PointerEvent) => {
      const width = side === "left" ? moved.clientX - box.left : box.right - moved.clientX;
      onPanel(dragTo(side, panel, width));
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  };
  const step = (event: KeyboardEvent) => {
    const grow = side === "left" ? "ArrowRight" : "ArrowLeft";
    const shrink = side === "left" ? "ArrowLeft" : "ArrowRight";
    if (event.key === grow) onPanel(dragTo(side, panel, panel.width + 16));
    else if (event.key === shrink) onPanel(dragTo(side, panel, panel.width - 16));
    else return;
    event.preventDefault();
  };
  return (
    <div
      class={`columns__edge columns__edge--${side}`}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={title}
      aria-valuemin={RULES[side].least}
      aria-valuemax={RULES[side].most}
      aria-valuenow={panel.width}
      title={COPY.dragPanel}
      onPointerDown={start}
      onDblClick={() => onPanel(resetOf(side))}
      onKeyDown={step}
    />
  );
}

function Side({ side, slot, panel, onPanel }: { side: Side; slot: SidePanel; panel: Panel; onPanel: (panel: Panel) => void }) {
  if (!panel.open) {
    return (
      <aside class={`columns__rail columns__rail--${side}`} style={{ width: `${shown(panel)}px` }} data-side={side}>
        <button type="button" class="columns__open" aria-label={slot.title} aria-expanded={false} onClick={() => onPanel({ ...panel, open: true })}>
          {slot.rail}
        </button>
      </aside>
    );
  }
  return (
    <aside class={`columns__panel columns__panel--${side}`} style={{ width: `${shown(panel)}px` }} data-side={side} aria-label={slot.title}>
      <div class="columns__content">{slot.content}</div>
      <Edge side={side} panel={panel} onPanel={onPanel} title={slot.title} />
    </aside>
  );
}

export function Columns({ left, main, right, panels, onPanels }: ColumnsProps) {
  return (
    <div class="columns">
      {left ? <Side side="left" slot={left} panel={panels.left} onPanel={(panel) => onPanels("left", panel)} /> : null}
      <main class="columns__main">{main}</main>
      {right ? <Side side="right" slot={right} panel={panels.right} onPanel={(panel) => onPanels("right", panel)} /> : null}
    </div>
  );
}
