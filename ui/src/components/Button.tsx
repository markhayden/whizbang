// A button (C1.0: the main action of a state, its second one, the lost-connection band's,
// the top bar's square ones). `main` is the one brass button of a place; `second` the
// outlined one beside it; `band` the outlined one on the brass band; `square` a 32 px icon
// button, which needs its words as `label`. A link is the same, given `href`.
import type { ComponentChildren } from "preact";

export type ButtonKind = "main" | "second" | "band" | "square";

export interface ButtonProps {
  kind?: ButtonKind;
  children: ComponentChildren;
  /** The words a reader is told, for a button that shows a mark rather than words. */
  label?: string;
  href?: string;
  disabled?: boolean;
  pressed?: boolean;
  onClick?: () => void;
}

export function Button({ kind = "second", children, label, href, disabled, pressed, onClick }: ButtonProps) {
  const className = `button button--${kind}`;
  if (href !== undefined && !disabled) {
    return (
      <a class={className} href={href} aria-label={label} onClick={onClick}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" class={className} aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}
