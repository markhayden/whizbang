// Drawn inputs (the v0.3 board, C; O1-29, 53, 59, 71, 73, 76, 86): a place is drawn on the
// canvas with a tool from the palette, each with its key; the field shows the place on a
// small copy of its picture, with Edit and Clear, or says how to draw it and that it is
// required; numbers are only an edit's fallback; a place clipped at the picture's edge says
// so; the result page names the place in a chip that shows it on the canvas.
import type { JSX } from "preact";
import { COPY } from "../copy/glossary";
import { type Box, Thumb } from "./Thumb";

export type DrawTool = "box" | "shape" | "brush" | "line" | "point" | "move";

const TOOL_MARKS: Record<DrawTool, JSX.Element> = {
  box: <rect x="1" y="2.5" width="12" height="9" fill="none" stroke="currentColor" stroke-width="1.5" />,
  shape: <path d="M2 11 L4 2 L12 5 L10 12 Z" fill="none" stroke="currentColor" stroke-width="1.5" />,
  brush: <path d="M2 12 C5 9 6 5 12 2" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />,
  line: <line x1="7" y1="1" x2="7" y2="13" stroke="currentColor" stroke-width="1.5" />,
  point: (
    <>
      <circle cx="7" cy="7" r="3" fill="currentColor" />
      <circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" />
    </>
  ),
  move: <path d="M7 1 V13 M1 7 H13 M7 1 L5 3 M7 1 L9 3 M7 13 L5 11 M7 13 L9 11 M1 7 L3 5 M1 7 L3 9 M13 7 L11 5 M13 7 L11 9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />,
};

const DRAWING: DrawTool[] = ["box", "shape", "brush", "line", "point"];

/** The palette: every drawing tool and Move, or only the tools a task offers (task B2b). */
export function ToolPalette({ current, tools, onPick }: { current: DrawTool; tools?: DrawTool[]; onPick?: (tool: DrawTool) => void }) {
  const one = (tool: DrawTool) => (
    <button type="button" class={`palette__tool${tool === current ? " palette__tool--on" : ""}`} aria-pressed={tool === current} aria-keyshortcuts={COPY.draw.tools[tool].key === "space" ? "Space" : COPY.draw.tools[tool].key.toUpperCase()} key={tool} onClick={() => onPick?.(tool)}>
      <svg class="palette__mark" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        {TOOL_MARKS[tool]}
      </svg>
      <span class="palette__name">{COPY.draw.tools[tool].name}</span>
      <span class="palette__key">{COPY.draw.tools[tool].key}</span>
    </button>
  );
  return (
    <div class="palette" role="toolbar" aria-label={COPY.draw.palette}>
      {(tools ?? DRAWING).map(one)}
      {tools ? null : <span class="palette__rule" />}
      {tools ? null : one("move")}
    </div>
  );
}

export interface PlacedBox {
  /** In the picture's pixels. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** The picture's size, to draw the place on its small copy. */
  picture: { width: number; height: number; src?: string };
}

function shareOf(box: PlacedBox): Box {
  return { left: box.left / box.picture.width, top: box.top / box.picture.height, width: box.width / box.picture.width, height: box.height / box.picture.height };
}

export function PlaceField({ label, place, onEdit, onClear }: { label: string; place?: PlacedBox; onEdit?: () => void; onClear?: () => void }) {
  return (
    <div class="place-field">
      <div class="place-field__head">
        <span class="place-field__label">{label}</span>
        {place ? <span class="place-field__aside">{COPY.draw.drawn}</span> : <span class="place-field__required">{COPY.draw.required}</span>}
      </div>
      {place ? (
        <div class="place-field__set">
          <Thumb size="field" src={place.picture.src} box={shareOf(place)} />
          <span class="place-field__words">
            <span class="place-field__what">{COPY.draw.box(place.width, place.height)}</span>
            <span class="place-field__from">{COPY.draw.from(place.left, place.top)}</span>
          </span>
          <span class="place-field__acts">
            <button type="button" class="place-field__edit" onClick={onEdit}>
              {COPY.draw.edit}
            </button>
            <button type="button" class="place-field__clear" onClick={onClear}>
              {COPY.draw.clear}
            </button>
          </span>
        </div>
      ) : (
        <div class="place-field__empty">
          <span class="place-field__box-mark" aria-hidden="true" />
          {COPY.draw.empty}
        </div>
      )}
    </div>
  );
}

/** The box as numbers: the edit's fallback, in the picture's pixels. */
export function EditBox({ place, onChange }: { place: PlacedBox; onChange?: (edge: "left" | "top" | "width" | "height", value: number) => void }) {
  const edges = ["left", "top", "width", "height"] as const;
  return (
    <fieldset class="edit-box">
      <legend class="edit-box__title">{COPY.draw.editBox}</legend>
      <div class="edit-box__fields">
        {edges.map((edge) => (
          <label class="edit-box__field" key={edge}>
            <span class="edit-box__label">{COPY.draw.edges[edge]}</span>
            <input class="edit-box__input" type="number" min="0" value={place[edge]} onInput={(event) => onChange?.(edge, Number((event.target as HTMLInputElement).value))} />
          </label>
        ))}
      </div>
      <p class="edit-box__note">{COPY.draw.pixels(place.picture.width, place.picture.height)}</p>
    </fieldset>
  );
}

export function Clipped({ width, height }: { width: number; height: number }) {
  return (
    <p class="clipped" role="status">
      <span class="clipped__word">{COPY.draw.clipped}</span>
      <span>{COPY.draw.trimmed(width, height)}</span>
    </p>
  );
}

/** The place on the result page, which shows it on the canvas. */
export function PlaceChip({ place, onShow }: { place: PlacedBox; onShow?: () => void }) {
  return (
    <button type="button" class="place-chip" onClick={onShow}>
      <Thumb size="chip" src={place.picture.src} box={shareOf(place)} />
      <span class="place-chip__what">{COPY.draw.chip(place.width, place.height)}</span>
      <span class="place-chip__show">{COPY.draw.show}</span>
    </button>
  );
}
