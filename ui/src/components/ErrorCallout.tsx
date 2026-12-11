// An error with its action (D4.03; C1.0, 6): a red badge, what ran and what it spent, one
// sentence in plain words, then the fix as the main button. The engine's exact words sit
// under "Details", never as the headline.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { COPY } from "../copy/glossary";
import { Badge, type BadgeKind } from "./Badge";

export interface ErrorCalloutProps {
  kind?: Extract<BadgeKind, "error" | "stopped">;
  /** What ran, how long, what it spent: "labels · 2.7 s · nothing spent". */
  facts: string;
  said: string;
  /** A line under it: the close ones, or the engine's words quoted. */
  hint?: string;
  /** The engine's exact words, shown under Details. */
  details?: string;
  action?: ComponentChildren;
}

export function ErrorCallout({ kind = "error", facts, said, hint, details, action }: ErrorCalloutProps) {
  const [open, setOpen] = useState(false);
  return (
    <section class="callout callout--error" role="alert">
      <div class="callout__body">
        <div class="callout__head">
          <Badge kind={kind} />
          <span class="callout__facts">{facts}</span>
        </div>
        <p class="callout__said">{said}</p>
        {hint || details ? (
          <p class="callout__hint">
            {hint}
            {hint && details ? " · " : null}
            {details ? (
              <button type="button" class="callout__details" aria-expanded={open} onClick={() => setOpen(!open)}>
                {COPY.notConnected.details}
              </button>
            ) : null}
          </p>
        ) : null}
        {details && open ? <p class="callout__engine">{details}</p> : null}
      </div>
      {action ? <div class="callout__action">{action}</div> : null}
    </section>
  );
}
