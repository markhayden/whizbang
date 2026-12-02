import type { ComponentChildren } from "preact";
import { cx } from "./cx";

/** An output of an earlier run that a port of this type can take. */
export interface Binding {
  /** The artifact's identity. */
  id: string;
  /** Its type: "mask", "location", "band_profile", "series", "plan", … */
  type: string;
  /** The run that made it, and its task, as text. */
  run: string;
  task: string;
  /**
   * What that run was asked, as text: its words and its pictures' names, as "Runs of this
   * task" says them; what tells two runs of one task apart.
   */
  asked?: string;
  /** When, already in words. */
  when: string;
  thumb?: string;
}

export interface BindingPickerProps {
  /** The type the port takes. */
  type: string;
  /** Earlier outputs; only those of the port's type are offered. */
  bindings: Binding[];
  /** The output picked, for a port that takes one. */
  value: string | null;
  /**
   * The outputs picked, in order, for a port that takes a list (select's masks): each row
   * is turned on and off, and says its place in the list (finding O1-47).
   */
  values?: string[];
  /** The most a list may hold: rows not picked are off once it is full. */
  most?: number | null;
  disabled?: boolean;
  /** A row pressed: the output to take, or, for a list, to turn on or off. */
  onPick?: (id: string) => void;
  /** Why the outputs of earlier runs could not be read, said in place of the list. */
  error?: string;
  /** Asks for the outputs of earlier runs past the last shown, when there may be more. */
  onMore?: () => void;
  /** The thumbnail of an output (a mask as a grey picture), drawn by the screen, which holds the token. */
  thumb?: (binding: Binding) => ComponentChildren;
}

/** The outputs of earlier runs of one type, newest first, for a port of that type. */
export function BindingPicker(props: BindingPickerProps) {
  const list = props.values;
  const offered = props.bindings.filter((binding) => binding.type === props.type);
  const failed = props.error ? (
    <p class="field__error" role="alert">
      {`Earlier ${props.type.replace(/_/g, " ")} outputs could not be read: ${props.error}`}
    </p>
  ) : null;
  if (offered.length === 0 && failed) return failed;
  if (offered.length === 0) {
    return <p class="binding-picker__empty">No earlier run made a {props.type.replace(/_/g, " ")} yet.</p>;
  }
  const more = props.onMore ? (
    <button type="button" class="link-button" onClick={props.onMore}>
      More {props.type.replace(/_/g, " ")} outputs
    </button>
  ) : null;
  return (
    <>
    <ul class="binding-picker" role="listbox" aria-label={`Earlier ${props.type.replace(/_/g, " ")} outputs`} aria-multiselectable={list ? "true" : undefined}>
      {offered.map((binding) => {
        const place = list ? list.indexOf(binding.id) : -1;
        const selected = list ? place >= 0 : binding.id === props.value;
        const full = list !== undefined && typeof props.most === "number" && list.length >= props.most && !selected;
        return (
          <li key={binding.id} role="option" aria-selected={selected ? "true" : "false"}>
            <button type="button" class={cx("binding-picker__row", selected && "binding-picker__row--selected")} disabled={props.disabled || full} aria-pressed={list ? (selected ? "true" : "false") : undefined} onClick={() => props.onPick?.(binding.id)}>
              {list ? (
                <span class="binding-picker__place mono" aria-label={selected ? `picked ${place + 1} of ${list.length}` : "not picked"}>
                  {selected ? String(place + 1) : ""}
                </span>
              ) : null}
              {props.thumb ? props.thumb(binding) : binding.thumb ? <img class="binding-picker__thumb" src={binding.thumb} alt="" /> : <span class="binding-picker__thumb" aria-hidden="true" />}
              <span class="binding-picker__words">
                <span class="binding-picker__task">{binding.asked || binding.task}</span>
                {binding.asked ? <span class="binding-picker__of">{binding.task}</span> : null}
              </span>
              <span class="binding-picker__run mono">{binding.run}</span>
              <span class="binding-picker__when mono">{binding.when}</span>
            </button>
          </li>
        );
      })}
    </ul>
    {more}
    {failed}
    </>
  );
}
