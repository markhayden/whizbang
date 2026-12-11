// The canvas's own controls (the v0.3 board, D; O1-34, 44, 46, 50, 66, 72, 85, 87): one view
// switcher, the picture's size always stated with the zoom, and the layer key on the canvas,
// where every item toggles its layer and a layer with nothing in it is struck through, not
// hidden. Worst-spot pins are numbered as the evidence list numbers them. The picture and
// its layers are drawn by the viewer (task B4a).
import { COPY } from "../copy/glossary";

export interface CanvasView {
  id: string;
  label: string;
  /** Opens a choice of its own (Compare ▾: side by side, swipe, difference). */
  more?: boolean;
}

export function ViewSwitch({ views, current, onPick }: { views: CanvasView[]; current: string; onPick?: (id: string) => void }) {
  return (
    <div class="views" role="group" aria-label={COPY.canvas.views}>
      {views.map((view) => (
        <button type="button" class={`views__view${view.id === current ? " views__view--on" : ""}`} aria-pressed={view.id === current} aria-haspopup={view.more ? "menu" : undefined} key={view.id} onClick={() => onPick?.(view.id)}>
          {view.more ? `${view.label} ▾` : view.label}
        </button>
      ))}
    </div>
  );
}

export interface ZoomProps {
  width: number;
  height: number;
  /** The zoom as a share: 0.51 is 51 %. */
  zoom: number;
  fit: boolean;
  onOut?: () => void;
  onFit?: () => void;
  onActual?: () => void;
  onIn?: () => void;
}

export function Zoom({ width, height, zoom, fit, onOut, onFit, onActual, onIn }: ZoomProps) {
  return (
    <div class="zoom" role="group" aria-label={COPY.canvas.zoom}>
      <span class="zoom__size">{COPY.canvas.size(width, height, Math.round(zoom * 100))}</span>
      <button type="button" class="zoom__button" aria-label={COPY.canvas.out} onClick={onOut}>
        −
      </button>
      <button type="button" class={`zoom__button${fit ? " zoom__button--on" : ""}`} aria-pressed={fit} onClick={onFit}>
        {COPY.canvas.fit}
      </button>
      <button type="button" class={`zoom__button${!fit && zoom === 1 ? " zoom__button--on" : ""}`} aria-pressed={!fit && zoom === 1} onClick={onActual}>
        1:1
      </button>
      <button type="button" class="zoom__button" aria-label={COPY.canvas.in} onClick={onIn}>
        +
      </button>
    </div>
  );
}

/** The looks a layer can have: the board's four, and the mask view's (D1.1b) and places' (D1.3). */
export type LayerLook = "painted" | "feathered" | "kept-out" | "your-box" | "edge-before" | "added" | "taken" | "kept" | "found" | "place" | "mask";

export interface Layer {
  look: LayerLook;
  label: string;
  on: boolean;
  /** Nothing in it: struck through, still there to say so. */
  empty?: boolean;
}

export function LayerKey({ layers, onToggle }: { layers: Layer[]; onToggle?: (look: LayerLook) => void }) {
  // A layer's words after a " · " are said quieter (05a: "The place · the picture is unchanged").
  return (
    <div class="layer-key" role="group" aria-label={COPY.canvas.layers}>
      {layers.map((layer) => (
        <button type="button" class={`layer-key__item${layer.empty ? " layer-key__item--empty" : ""}`} aria-pressed={layer.on} key={layer.look} onClick={() => onToggle?.(layer.look)}>
          <span class={`layer-key__swatch layer-key__swatch--${layer.look}`} />
          <span class="layer-key__label">{layer.empty ? <s>{layer.label}</s> : <Said label={layer.label} />}</span>
          {layer.empty ? <span class="visually-hidden">{COPY.canvas.empty}</span> : null}
        </button>
      ))}
    </div>
  );
}

function Said({ label }: { label: string }) {
  const at = label.indexOf(" · ");
  if (at < 0) return <>{label}</>;
  return (
    <>
      {label.slice(0, at)}
      <span class="layer-key__quiet">{label.slice(at)}</span>
    </>
  );
}

/** A worst spot's pin on the picture, numbered as the evidence list is. */
export function SpotPin({ number, worst }: { number: number; worst?: boolean }) {
  return <span class={`spot-pin${worst ? " spot-pin--worst" : ""}`}>{number}</span>;
}
