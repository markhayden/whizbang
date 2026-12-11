// A kit's panel and the tools panel (C1.0, 3; frame D3.1): a head with the kit's mark in its
// tone (or none, for Tools), its name, its line and how many it holds; then a row a task or a
// family of tools, each with what it takes and makes or how many tools; then the rest, named
// in one line that opens them all.
import type { Tone } from "./kitTone";

export interface ListRow {
  label: string;
  /** "image + words → image", or a count. */
  aside: string;
  href: string;
}

export interface ListPanelProps {
  title: string;
  line: string;
  /** "8 tasks". */
  count: string;
  /** A kit's tone, which draws its mark; Tools has none. */
  tone?: Tone;
  rows: ListRow[];
  /** "+4 tasks: at a place, a rectangle, a seam, protect ›". */
  more?: { label: string; href: string };
}

export function ListPanel({ title, line, count, tone, rows, more }: ListPanelProps) {
  return (
    <section class={`list-panel${tone ? " list-panel--kit" : ""}`} aria-label={title}>
      <header class="list-panel__head">
        <span class="list-panel__name">
          {tone ? (
            <span class={`list-panel__mark tone--${tone}`}>
              <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4 13l6-9 6 9" class="list-panel__glyph" />
                <path d="M3 16h14" class="list-panel__glyph" />
              </svg>
            </span>
          ) : null}
          <h2 class="list-panel__title">{title}</h2>
          <span class="list-panel__line">{line}</span>
        </span>
        <span class="list-panel__count">{count}</span>
      </header>
      <ul class="list-panel__rows">
        {rows.map((row) => (
          <li key={row.href}>
            <a class="list-panel__row" href={row.href}>
              <span>{row.label}</span>
              <span class="list-panel__aside">{row.aside}</span>
            </a>
          </li>
        ))}
      </ul>
      {more ? (
        <a class="list-panel__more" href={more.href}>
          {more.label}
        </a>
      ) : null}
    </section>
  );
}
