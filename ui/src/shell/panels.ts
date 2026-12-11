// The side panels' rules (plan mU, task B1c, item 1; spec decision 10; the v0.3 board's
// "Panels" and "Page template"): the three columns never move during a run; each side panel
// is open at a width or shut to a 44 px rail; dragged below its least width it snaps to the
// rail, past its most it stops there; a double-click puts back its first width; `[`, `]` and
// ⌘\ toggle them. Under 1360 px of window both start as rails; under 1280 the page keeps its
// 1280 and scrolls sideways. A panel's width and whether it is open are remembered in this
// browser, and the page works the same when they cannot be.

export type Side = "left" | "right";

/** A shut panel's rail. */
export const RAIL = 44;
/** Below this width of window the panels start as rails. */
export const RAILS_BELOW = 1360;
/** Below this width of window the page scrolls sideways rather than narrowing. */
export const SCROLL_BELOW = 1280;

export interface Rule {
  /** The width it opens at first, as the frames draw it. */
  initial: number;
  least: number;
  most: number;
}

/** The form or inputs panel on the left, 380 in the frames; the result's facts on the right, 320. */
export const RULES: Readonly<Record<Side, Rule>> = {
  left: { initial: 380, least: 300, most: 560 },
  right: { initial: 320, least: 260, most: 480 },
};

export interface Panel {
  open: boolean;
  /** The width it has when open, kept while it is a rail. */
  width: number;
}

/** How a panel starts: as remembered, but a rail in a window under 1360 px. */
export function startOf(side: Side, windowWidth: number, remembered?: Panel | null): Panel {
  const rule = RULES[side];
  const width = remembered && Number.isFinite(remembered.width) ? clamp(remembered.width, rule.least, rule.most) : rule.initial;
  if (windowWidth < RAILS_BELOW) return { open: false, width };
  return { open: remembered ? remembered.open : true, width };
}

/** A drag of the panel's edge to this width: past its most it stops; under its least it snaps to the rail. */
export function dragTo(side: Side, panel: Panel, width: number): Panel {
  const rule = RULES[side];
  if (width < rule.least) return { open: false, width: panel.width };
  return { open: true, width: Math.min(Math.round(width), rule.most) };
}

/** A double-click on the edge: open at its first width. */
export function resetOf(side: Side): Panel {
  return { open: true, width: RULES[side].initial };
}

export function toggled(panel: Panel): Panel {
  return { ...panel, open: !panel.open };
}

/** The width the panel takes on the page. */
export function shown(panel: Panel): number {
  return panel.open ? panel.width : RAIL;
}

function clamp(value: number, least: number, most: number): number {
  return Math.min(most, Math.max(least, Math.round(value)));
}

const KEY = "whizbang.panels";

/** The panels as this browser remembers them, or none: storage that is empty, refused or garbled. */
export function recall(storage: Pick<Storage, "getItem"> | null): Partial<Record<Side, Panel>> {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Record<Side, Panel>>;
    const out: Partial<Record<Side, Panel>> = {};
    for (const side of ["left", "right"] as const) {
      const one = parsed[side];
      if (one && typeof one.open === "boolean" && typeof one.width === "number") out[side] = { open: one.open, width: one.width };
    }
    return out;
  } catch {
    return {};
  }
}

/** Remember the panels; storage that refuses is let be. */
export function remember(storage: Pick<Storage, "setItem"> | null, panels: Record<Side, Panel>): void {
  try {
    storage?.setItem(KEY, JSON.stringify(panels));
  } catch {
    // Not remembered: the page works the same.
  }
}
