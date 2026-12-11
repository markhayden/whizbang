// A place for the brand's art (D3.1's emblem and crew banner): an empty frame of the art's
// size until the art is given, so the page does not move when it comes; then the art with
// the words it is given (carried in meaning from ui/src/components/BrandArt.tsx).
export type BrandSlot = "emblem" | "crew" | "mark";

export function BrandArt({ kind, alt, src }: { kind: BrandSlot; alt: string; src?: string }) {
  return (
    <span class={`brand-art brand-art--${kind}${src ? "" : " brand-art--empty"}`} data-brand-slot={kind}>
      {src ? <img class="brand-art__img" src={src} alt={alt} /> : null}
    </span>
  );
}
