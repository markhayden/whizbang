// The found-things picker (frame D1.2): what a finder returned, one row a thing, numbered as
// its chip on the picture is, each with how sure the finder was and its share of the
// picture; tick any number of them, or all or none. On the picture, a picked thing has a
// bright outline and its number; the rest stay as faint outlines.
import { COPY } from "../copy/glossary";
import { Thumb } from "./Thumb";

export interface FoundThing {
  name: string;
  /** How sure the finder is, 0 to 1, and the thing's share of the picture. */
  sure: number;
  share: number;
  picked: boolean;
  src?: string;
}

const percent = (share: number, places = 0) => `${(share * 100).toFixed(places)}%`;

export function FoundPicker({ found, onToggle, onAll, onNone }: { found: FoundThing[]; onToggle?: (index: number) => void; onAll?: () => void; onNone?: () => void }) {
  return (
    <fieldset class="found">
      <legend class="found__head">
        <span class="found__title">{COPY.foundThings.keep}</span>
      </legend>
      <span class="found__all">
        <button type="button" class="found__pick-all" onClick={onAll}>
          {COPY.foundThings.all}
        </button>
        <button type="button" class="found__pick-all" onClick={onNone}>
          {COPY.foundThings.none}
        </button>
      </span>
      <ul class="found__list">
        {found.map((thing, index) => (
          <li class={`found__row${thing.picked ? " found__row--picked" : ""}`} key={`${index}`}>
            <label class="found__label">
              <input type="checkbox" class="control__box" checked={thing.picked} onChange={() => onToggle?.(index)} />
              <Thumb size="chip" src={thing.src} />
              <span class="found__words">
                <span class="found__name">{`${index + 1} · ${thing.name}`}</span>
                <span class="found__figures">{COPY.foundThings.figures(percent(thing.sure), percent(thing.share, 1))}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p class="found__note">{COPY.foundThings.note}</p>
    </fieldset>
  );
}

/** A found thing's number on the picture, bright when picked. */
export function FoundChip({ number, picked }: { number: number; picked: boolean }) {
  return <span class={`found-chip${picked ? " found-chip--picked" : ""}`}>{number}</span>;
}
