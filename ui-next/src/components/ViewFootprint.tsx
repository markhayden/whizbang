// Where a view looks, on its panorama (frame D2.1): a dashed outline around the part of the
// panorama the flat view shows, centred on its facing (0° the panorama's middle, 180° its
// seam) and its tilt, as wide as its field. A view that straddles the wrap edge is one view
// drawn at both edges.
export interface Look {
  /** Degrees: 0 faces the middle of the panorama, 180 its seam. */
  facing: number;
  /** Degrees up from the horizon. */
  tilt: number;
  /** Degrees across. */
  field: number;
}

export interface Piece {
  left: number;
  width: number;
  top: number;
  height: number;
}

/** The outline's pieces, in fractions of the panorama: one, or two when it wraps. */
export function footprint({ facing, tilt, field }: Look): Piece[] {
  const width = Math.min(1, field / 360);
  const height = Math.min(1, field / 180);
  const top = Math.min(1 - height, Math.max(0, 0.5 - tilt / 180 - height / 2));
  const centre = (((facing / 360 + 0.5) % 1) + 1) % 1;
  const left = centre - width / 2;
  if (left < 0) return [{ left: left + 1, width: -left, top, height }, { left: 0, width: width + left, top, height }];
  if (left + width > 1) return [{ left, width: 1 - left, top, height }, { left: 0, width: left + width - 1, top, height }];
  return [{ left, width, top, height }];
}

const pct = (share: number) => `${Math.round(share * 10000) / 100}%`;

export function ViewFootprint({ look, label }: { look: Look; label: string }) {
  const pieces = footprint(look);
  return (
    <span class="footprint" role="img" aria-label={label}>
      {pieces.map((piece, index) => (
        <span
          class={`footprint__piece${pieces.length > 1 ? (index === 0 ? " footprint__piece--right" : " footprint__piece--left") : ""}`}
          style={{ left: pct(piece.left), width: pct(piece.width), top: pct(piece.top), height: pct(piece.height) }}
          key={index}
        />
      ))}
    </span>
  );
}
