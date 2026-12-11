// The wordmark (every frame's top bar; D3.1's Home at its larger size): the name set in type
// until its art is given, then the art, named by the same word for a reader that does not
// see it (carried in meaning from ui/src/components/Wordmark.tsx).
import { PRODUCT_NAME } from "../copy/glossary";

export function Wordmark({ src, size = "bar" }: { src?: string; size?: "bar" | "home" }) {
  if (src) return <img class={`wordmark wordmark--${size}`} src={src} alt={PRODUCT_NAME} />;
  return <span class={`wordmark wordmark--type wordmark--${size}`}>{PRODUCT_NAME}</span>;
}
