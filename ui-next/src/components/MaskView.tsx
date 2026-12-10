// The mask view (frame D1.1b: one look for every page with a mask). Over the picture, the
// rest dimmed, the mask a light veil with a white edge; what a step added, or its soft edge,
// gold; what it took away, red; what was kept out, cyan stripes; its edge before, a thin
// white line. Or the mask alone: white is changed, black is left alone, grey blends. Each
// layer is a mask image (white or opaque where it holds), so the viewer (task B4a) gives it
// the pictures the run made, and the gallery small drawn ones.
import { COPY } from "../copy/glossary";

export type MaskLayer = "added" | "taken" | "kept-out" | "edge-before";

export interface MaskViewProps {
  picture?: string;
  /** The mask now. */
  mask: string;
  /** Its edge, drawn white. */
  edge?: string;
  layers?: Partial<Record<MaskLayer, string>>;
  /** The mask alone, as Save mask writes it. */
  only?: boolean;
  label: string;
}

/**
 * An address as a CSS string: a quote, a backslash or a line break in it is written as its
 * escape, so an address the host hands the page can never end the `url("…")` it is put in.
 */
export function cssUrl(src: string): string {
  return `url("${src.replace(/["\\\n\r\f]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}")`;
}

const masked = (src: string) => ({ maskImage: cssUrl(src), WebkitMaskImage: cssUrl(src) });

export function MaskView({ picture, mask, edge, layers = {}, only, label }: MaskViewProps) {
  if (only) {
    return (
      <div class="mask-view mask-view--only" role="img" aria-label={label}>
        <span class="mask-view__layer mask-view__white" style={masked(mask)} />
      </div>
    );
  }
  const order: MaskLayer[] = ["kept-out", "added", "taken", "edge-before"];
  return (
    <div class="mask-view" role="img" aria-label={label}>
      {picture ? <img class="mask-view__picture" src={picture} alt="" /> : <span class="mask-view__picture mask-view__ground" />}
      <span class="mask-view__dim" />
      <span class="mask-view__layer mask-view__lit" style={masked(mask)}>
        {picture ? <img class="mask-view__picture" src={picture} alt="" /> : <span class="mask-view__picture mask-view__ground" />}
      </span>
      <span class="mask-view__layer mask-view__veil" style={masked(mask)} />
      {order.map((kind) => {
        const src = layers[kind];
        return src ? <span class={`mask-view__layer mask-view__${kind}`} data-layer={kind} style={masked(src)} key={kind} /> : null;
      })}
      {edge ? <span class="mask-view__layer mask-view__edge" style={masked(edge)} /> : null}
    </div>
  );
}

/** The key over the states: what each look means. */
export function MaskKey() {
  const looks = ["mask", "before", "added", "taken", "kept-out"] as const;
  return (
    <ul class="mask-key">
      {looks.map((look) => (
        <li class="mask-key__item" key={look}>
          <span class={`mask-key__swatch mask-key__swatch--${look}`} />
          {COPY.maskKey[look]}
        </li>
      ))}
    </ul>
  );
}
