// A small copy of a picture with the place drawn on it in gold (the v0.3 board, C and D: a
// drawn input's field, the step chain, the result page's chip). The place is in fractions of
// the picture, so it sits where it was drawn at any size. With no picture yet, a grey ground.
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function Thumb({ src, box, size, alt = "" }: { src?: string; box?: Box; size: "chip" | "field" | "step"; alt?: string }) {
  const pct = (share: number) => `${Math.round(share * 1000) / 10}%`;
  return (
    <span class={`thumb thumb--${size}`}>
      {src ? <img class="thumb__img" src={src} alt={alt} /> : null}
      {box ? <span class="thumb__box" style={{ left: pct(box.left), top: pct(box.top), width: pct(box.width), height: pct(box.height) }} /> : null}
    </span>
  );
}
