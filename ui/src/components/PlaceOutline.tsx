// A place on the picture (frame D1.3): a dashed outline with a handle at each corner to
// change it, and its size in the picture's pixels under it. A shape is its points joined;
// shift-click continues a stroke. Positions are fractions of the picture.
import type { Box } from "./Thumb";

const pct = (share: number) => `${Math.round(share * 1000) / 10}%`;

export function PlaceOutline({ box, size }: { box: Box; size: string }) {
  return (
    <span class="place-outline" style={{ left: pct(box.left), top: pct(box.top), width: pct(box.width), height: pct(box.height) }}>
      {(["nw", "ne", "sw", "se"] as const).map((corner) => (
        <span class={`place-outline__handle place-outline__handle--${corner}`} key={corner} />
      ))}
      <span class="place-outline__size">{size}</span>
    </span>
  );
}

/** A shape: its points, in fractions of the picture, on a drawing the picture's size. */
export function PlaceShape({ points }: { points: Array<[number, number]> }) {
  return (
    <svg class="place-shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <polygon class="place-shape__line" points={points.map(([x, y]) => `${Math.round(x * 1000) / 10},${Math.round(y * 1000) / 10}`).join(" ")} />
    </svg>
  );
}
