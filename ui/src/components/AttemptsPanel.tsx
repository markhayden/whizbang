// A checked task's attempts (C1.0, 7; frame D2.4): how many of those asked ran, each attempt
// with what came of it, the attempts not run and why, and the judge's answer to each question,
// coloured by how sure it was. A term a newcomer won't know carries its info mark, given by
// the page as an info mark whose term is written as a word, so the glossary test reads it.
import type { ComponentChildren } from "preact";
import { COPY } from "../copy/glossary";

export interface AttemptLine {
  title: string;
  said: string;
  tone: "pass" | "unsure" | "lacquer" | "muted";
  /** The info mark of a term the line uses. */
  info?: ComponentChildren;
}

export function AttemptsPanel({ ran, asked, lines }: { ran: number; asked: number; lines: AttemptLine[] }) {
  return (
    <section class="attempts" aria-label={COPY.attempts.title}>
      <header class="attempts__head">
        <h3 class="board-caption board-caption--small">{COPY.attempts.title}</h3>
        <span class="attempts__count">{COPY.attempts.of(ran, asked)}</span>
      </header>
      <ul class="attempts__list">
        {lines.map((line) => (
          <li class="attempts__line" key={line.title}>
            <span class="attempts__title">
              {line.title}
              {line.info}
            </span>
            <span class={`attempts__said attempts__said--${line.tone}`}>{line.said}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
