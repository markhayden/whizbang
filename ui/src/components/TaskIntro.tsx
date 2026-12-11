// A task's intro (the v0.3 board, E; O1-43), on the form and on the result page: the kit and
// the kind of task in the kit's tone, the title, what it does in plain words, what to use it
// for, what it isn't for, and a known limit. Its short form, for a result page's panel, is
// the title, one sentence and "About this task".
import { COPY } from "../copy/glossary";
import type { Tone } from "./kitTone";

export interface TaskIntroProps {
  kit: string;
  tone: Tone;
  /** "EDIT", "CHECK", "TOOL". */
  kind: string;
  title: string;
  said: string;
  useFor?: string;
  notFor?: string;
  limit?: string;
}

export function TaskIntro({ kit, tone, kind, title, said, useFor, notFor, limit }: TaskIntroProps) {
  return (
    <section class="intro" aria-label={title}>
      <div class={`intro__kit tone-text--${tone}`}>
        <span class={`intro__tone tone--${tone}`} />
        {`${kit} · ${kind}`.toUpperCase()}
      </div>
      <h2 class="intro__title">{title}</h2>
      <p class="intro__said">{said}</p>
      {useFor || notFor ? (
        <dl class="intro__uses">
          {useFor ? (
            <div class="intro__use">
              <dt class="intro__for">{COPY.intro.useFor}</dt>
              <dd>{useFor}</dd>
            </div>
          ) : null}
          {notFor ? (
            <div class="intro__use">
              <dt class="intro__not">{COPY.intro.notFor}</dt>
              <dd>{notFor}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {limit ? (
        <p class="intro__limit">
          <span class="intro__limit-word">{COPY.intro.limit}</span>
          <span>{limit}</span>
        </p>
      ) : null}
    </section>
  );
}

export function TaskIntroShort({ title, said, about }: { title: string; said: string; about: string }) {
  return (
    <section class="intro intro--short" aria-label={title}>
      <h2 class="intro__title">{title}</h2>
      <p class="intro__said">
        {said}{" "}
        <a class="intro__about" href={about}>
          {COPY.intro.about}
        </a>
      </p>
    </section>
  );
}
