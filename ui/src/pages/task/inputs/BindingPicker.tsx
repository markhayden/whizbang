// A field that takes a mask, a place, a band or a plan (frame D6.2, section 5; plan mU, task
// B2b): it offers only the earlier runs' outputs of its type, newest first, read fresh, each
// drawn and told apart by what its run was asked; a port that takes a list picks several, in
// order. A mask field also takes a grey mask file dropped on it, kept on the picture the form
// shows (task H2's `POST /api/masks`); a place field says it can be drawn instead.
import type { ComponentChildren } from "preact";
import type { TaskField } from "../../../api/types";
import { COPY } from "../../../copy/glossary";
import { picturesOf } from "../fields";
import { idsOf, labelOf, takesList } from "../form";
import { useDrop } from "./drop";
import type { Binding } from "./pick";
import { PickHead } from "./PictureInputs";

export interface BindingPickerProps {
  field: TaskField;
  bindings: Binding[];
  value: unknown;
  /** Why the earlier outputs could not be read, in place of the list. */
  failed?: string | null;
  more?: boolean;
  from?: boolean;
  /** What the field says under it: a drop refused, a place clipped. */
  error?: string | null;
  /** Each row's small picture. */
  thumb?: (binding: Binding) => ComponentChildren;
  /** The field's own line above the list: a place drawn, or how to draw one. */
  lead?: ComponentChildren;
  /** Where the list ends: draw a new one, or drop a mask. */
  foot?: string;
  dropping?: boolean;
  onPick?: (id: string) => void;
  onMore?: () => void;
  onDrop?: (files: File[]) => void;
}

/** An artifact type in words: "band_profile" is "band profile". */
export function typeWords(type: string | null | undefined): string {
  return (type ?? "output").replace(/_/g, " ");
}

export function BindingPicker({ field, bindings, value, failed, more, from, error, thumb, lead, foot, dropping, onPick, onMore, onDrop }: BindingPickerProps) {
  const many = takesList(field);
  const picked = idsOf(value);
  const type = typeWords(field.artifact);
  const words = COPY.inputs.binding;
  const { ref, over } = useDrop<HTMLDivElement>(
    onDrop
      ? (files) => {
          const pictures = picturesOf(files);
          if (pictures.length > 0) onDrop(pictures.slice(0, 1));
        }
      : undefined,
  );
  return (
    <div ref={ref} class={`task-field binding${over ? " binding--over" : ""}`} data-field={field.name}>
      <PickHead field={field} from={from} aside={many ? words.picked(picked.length) : words.only(type, bindings.length)} />
      {lead}
      <div class="binding__box" id={`field-${field.name}`}>
        <p class="binding__head">{words.head(labelOf(field))}</p>
        {many ? <p class="binding__takes">{words.takes(field.count?.min ?? 0, field.count?.max ?? null, type)}</p> : null}
        {failed ? (
          <p class="task-field__error binding__failed" role="alert">
            {words.failed(type, failed)}
          </p>
        ) : bindings.length === 0 ? (
          <p class="binding__none">{words.none(type)}</p>
        ) : (
          <ul class="binding__list" role="listbox" aria-label={words.head(labelOf(field))} aria-multiselectable={many ? "true" : undefined}>
            {bindings.map((binding) => {
              const at = picked.indexOf(binding.id);
              return (
                <li key={binding.id} role="option" aria-selected={at >= 0 ? "true" : "false"} class={`binding__item${at >= 0 ? " binding__item--on" : ""}`}>
                  <button type="button" class="binding__row" onClick={() => onPick?.(binding.id)}>
                    <span class="binding__thumb">{thumb?.(binding)}</span>
                    <span class="binding__words">
                      <span class="binding__asked">{binding.asked ?? binding.task}</span>
                      <span class="binding__of">{[binding.asked ? binding.task : null, binding.run, binding.when].filter(Boolean).join(" · ")}</span>
                    </span>
                    {many && at >= 0 ? <span class="binding__place">{at + 1}</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {more ? (
          <button type="button" class="pick-link binding__more" onClick={onMore}>
            {words.more}
          </button>
        ) : null}
        {dropping ? <p class="binding__foot">{words.dropping}</p> : foot ? <p class="binding__foot">{foot}</p> : null}
      </div>
      {error ? (
        <p class="task-field__error" role="alert">
          {error}
        </p>
      ) : field.purpose ? (
        <p class="task-field__purpose">{field.purpose}</p>
      ) : null}
    </div>
  );
}
