// A saved example (C1.0, 4; frame D3b.1): its picture, its name and what it holds, and Open.
// Opening it fills in its task's form as a draft; when that task already has a draft that
// has not run, the card asks first, in place: Replace draft, or Open my draft.
import { COPY } from "../copy/glossary";

export interface ExampleCardProps {
  picture?: string;
  /** "change_map · added". */
  name: string;
  /** "change_map · 2 pictures". */
  line: string;
  /** The task whose draft it would replace, while it asks. */
  asking?: string;
  onOpen?: () => void;
  onReplace?: () => void;
  onOpenDraft?: () => void;
}

export function ExampleCard({ picture, name, line, asking, onOpen, onReplace, onOpenDraft }: ExampleCardProps) {
  return (
    <article class={`example${asking ? " example--asking" : ""}`} aria-label={name}>
      {picture ? <img class="example__picture" src={picture} alt="" /> : <span class="example__picture" />}
      {asking ? (
        <div class="example__ask" role="group" aria-label={name}>
          <p class="example__question">{COPY.example.replace(asking)}</p>
          <div class="example__buttons">
            <button type="button" class="example__button example__button--main" onClick={onReplace}>
              {COPY.example.replaceDraft}
            </button>
            <button type="button" class="example__button" onClick={onOpenDraft}>
              {COPY.example.openDraft}
            </button>
          </div>
        </div>
      ) : (
        <div class="example__foot">
          <div class="example__words">
            <span class="example__name">{name}</span>
            <span class="example__line">{line}</span>
          </div>
          <button type="button" class="example__open" onClick={onOpen}>
            {COPY.example.open}
          </button>
        </div>
      )}
    </article>
  );
}
