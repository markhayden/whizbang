// The info mark and its card (the v0.3 board's "Info icon and tooltip"; frame 01): an (i)
// beside a term a newcomer won't know; hover, focus or a click opens a card with the term's
// title, its glossary words and at most one link. The words come from the glossary and only
// from it: a term that is not there shows no mark (glossary.test.ts fails on one in a source).
import { useState } from "preact/hooks";
import { COPY, termOf } from "../copy/glossary";

export interface InfoTipProps {
  /** The glossary's term, exactly as it names it. */
  term: string;
  /** The card's one link, if it has one. */
  link?: { label: string; href: string };
  /** Open from the start: the gallery's "hover / open" state. */
  open?: boolean;
}

let made = 0;

export function InfoTip({ term, link, open: openAtFirst = false }: InfoTipProps) {
  const [open, setOpen] = useState(openAtFirst);
  const [id] = useState(() => `info-${(made += 1)}`);
  const found = termOf(term);
  if (!found) return null;
  return (
    <span class="info" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(openAtFirst)}>
      <button
        type="button"
        class={`info__mark${open ? " info__mark--open" : ""}`}
        aria-label={COPY.infoTitle(found.term)}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen(!open)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(openAtFirst)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
      >
        i
      </button>
      {open ? (
        <span class="info__card" role="tooltip" id={id} data-theme="light">
          <span class="info__title">{COPY.infoTitle(found.term)}</span>
          <span class="info__text">{found.text}</span>
          {link ? (
            <a class="info__link" href={link.href}>
              {link.label}
            </a>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
