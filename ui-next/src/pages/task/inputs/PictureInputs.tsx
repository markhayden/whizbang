// A picture field and a field that takes a list of pictures (frame D6.2, sections 1, 2 and 4;
// plan mU, task B2b). Empty, a field is a drop target with two ways in: the library and a
// file. Filled, it names the picture (the name it was given, never its identity), its size
// and whether it is flat or a 360° panorama. A picture twice as wide as tall is asked about
// once before it is sent; one over the host's limit is refused before it is sent, naming the
// limit. A list says how many it takes and how many it has, in order, each moved or taken
// out; the add row goes at its most.
import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";
import type { Client } from "../../../api/client";
import type { Picture, TaskField } from "../../../api/types";
import { COPY } from "../../../copy/glossary";
import { PictureThumb, picturesOf } from "../fields";
import { labelOf } from "../form";
import { useDrop } from "./drop";

/** A file a field asks about before it is sent: is it a panorama? */
export interface Asking {
  name: string;
  width: number;
  height: number;
  answer: (panorama: boolean) => void;
}

function From() {
  return <span class="pick-from">{COPY.inputs.fromRun}</span>;
}

/** A field's label line: its label, the "from the run" tag while a sent value is untouched, and what it says beside it. */
export function PickHead({ field, from, aside }: { field: TaskField; from?: boolean; aside?: ComponentChildren }) {
  return (
    <div class="task-field__head">
      <span class="task-field__label-line">
        <label class="task-field__label" for={`field-${field.name}`}>
          {labelOf(field)}
        </label>
        {from ? <From /> : null}
      </span>
      {aside ? <span class="task-field__aside">{aside}</span> : null}
    </div>
  );
}

function Said({ field, error }: { field: TaskField; error?: string | null }) {
  if (error) {
    return (
      <p class="task-field__error" id={`error-${field.name}`} role="alert">
        {error}
      </p>
    );
  }
  return field.purpose ? <p class="task-field__purpose">{field.purpose}</p> : null;
}

/**
 * Where a picture is dropped, picked from the library or chosen as a file; a drop of
 * anything but a PNG or a JPEG is refused on the page (the chooser's `accept` does not hold
 * a drop to it).
 */
function DropTarget({ id, label, many, compact, onFiles, onRefused, onLibrary }: { id: string; label: string; many?: boolean; compact?: boolean; onFiles: (files: File[]) => void; onRefused: (said: string) => void; onLibrary: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const take = (given: File[]) => {
    const files = picturesOf(given);
    if (files.length > 0) onFiles(many ? files : files.slice(0, 1));
    else if (given.length > 0) onRefused(COPY.form.picture.notPicture);
  };
  const { ref, over } = useDrop<HTMLDivElement>(take);
  return (
    <div ref={ref} class={`pick-drop${over ? " pick-drop--over" : ""}${compact ? " pick-drop--add" : ""}`}>
      {compact ? (
        <span class="pick-drop__title">
          {COPY.inputs.list.add}
          <span class="pick-drop__said">{COPY.inputs.list.addSaid}</span>
        </span>
      ) : (
        <span class="pick-drop__title">{COPY.inputs.dropHere}</span>
      )}
      <span class="pick-drop__ways">
        <button type="button" class="pick-link" onClick={onLibrary}>
          {COPY.inputs.fromLibrary}
        </button>
        <span aria-hidden="true"> · </span>
        <button type="button" class="pick-link" aria-label={COPY.form.picture.chooseFor(label)} onClick={() => input.current?.click()}>
          {COPY.inputs.importFile}
        </button>
      </span>
      <input
        ref={input}
        id={id}
        class="visually-hidden"
        type="file"
        accept="image/png,image/jpeg"
        multiple={many}
        tabIndex={-1}
        aria-label={label}
        onChange={(event) => {
          const chosen = Array.from((event.currentTarget as HTMLInputElement).files ?? []);
          (event.currentTarget as HTMLInputElement).value = "";
          take(chosen);
        }}
      />
    </div>
  );
}

/** The question a picture twice as wide as tall is asked once, before it is sent (D6.2, 2). */
export function PanoramaQuestion({ asking }: { asking: Asking }) {
  const words = COPY.inputs.ask;
  return (
    <div class="pick-ask" role="group" aria-label={words.title(asking.name, asking.width, asking.height)}>
      <span class="pick-ask__tag">{words.tag}</span>
      <span class="pick-ask__title">{words.title(asking.name, asking.width, asking.height)}</span>
      <span class="pick-ask__said">{words.said}</span>
      <span class="pick-ask__answers">
        <button type="button" class="button button--main" onClick={() => asking.answer(true)}>
          {words.panorama}
        </button>
        <button type="button" class="button button--second" onClick={() => asking.answer(false)}>
          {words.flat}
        </button>
      </span>
    </div>
  );
}

/** A picture's words: its name, never its identity, and its size with its projection. */
function Named({ picture }: { picture?: Picture }) {
  return (
    <span class="task-picture__words">
      <span class="task-picture__name">{picture?.name || COPY.inputs.unnamed}</span>
      {picture?.width && picture.height ? <span class="task-picture__size">{COPY.inputs.sized(picture.width, picture.height, picture.projection)}</span> : null}
    </span>
  );
}

export interface PictureFieldProps {
  field: TaskField;
  client: Client;
  value: unknown;
  pictures: Record<string, Picture>;
  error?: string | null;
  from?: boolean;
  asking?: Asking | null;
  onFiles: (files: File[]) => void;
  onRefused: (said: string) => void;
  onClear: () => void;
  onLibrary: () => void;
}

/** One picture: a drop target with two ways in, or the picture named with its size and Change. */
export function PictureField({ field, client, value, pictures, error, from, asking, onFiles, onRefused, onClear, onLibrary }: PictureFieldProps) {
  const id = typeof value === "string" && value !== "" ? value : null;
  return (
    <div class="task-field task-picture" data-field={field.name}>
      <PickHead field={field} from={from} />
      {id ? (
        <div class="task-picture__set" data-picture={id}>
          <PictureThumb client={client} id={id} />
          <Named picture={pictures[id]} />
          <button type="button" class="pick-link" onClick={onClear}>
            {COPY.inputs.change}
          </button>
        </div>
      ) : asking ? (
        <PanoramaQuestion asking={asking} />
      ) : (
        <DropTarget id={`field-${field.name}`} label={labelOf(field)} onFiles={onFiles} onRefused={onRefused} onLibrary={onLibrary} />
      )}
      <Said field={field} error={error} />
    </div>
  );
}

export interface ListFieldProps extends Omit<PictureFieldProps, "value" | "onClear"> {
  value: string[];
  onMove: (from: number, to: number) => void;
  onRemove: (at: number) => void;
}

/** A list of pictures in order, held to the port's count: moved up or down, taken out, added to until its most. */
export function ListField({ field, client, value, pictures, error, from, asking, onFiles, onRefused, onLibrary, onMove, onRemove }: ListFieldProps) {
  const least = field.count?.min ?? 0;
  const most = field.count?.max ?? null;
  const room = most === null || value.length < most;
  const short = value.length < least;
  return (
    <div class="task-field task-picture" data-field={field.name}>
      <PickHead field={field} from={from} aside={COPY.inputs.list.count(value.length, least, most)} />
      <ol class="pick-list" id={`list-${field.name}`} data-short={short ? "true" : undefined}>
        {value.map((id, at) => {
          const name = pictures[id]?.name || COPY.inputs.unnamed;
          return (
            <li class="pick-list__row" key={`${id}:${at}`} data-picture={id}>
              <span class="pick-list__index">{at + 1}</span>
              <PictureThumb client={client} id={id} />
              <span class="pick-list__label">{name}</span>
              <span class="pick-list__acts">
                <button type="button" class="pick-list__act" aria-label={COPY.inputs.list.up(name)} disabled={at === 0} onClick={() => onMove(at, at - 1)}>
                  ↑
                </button>
                <button type="button" class="pick-list__act" aria-label={COPY.inputs.list.down(name)} disabled={at === value.length - 1} onClick={() => onMove(at, at + 1)}>
                  ↓
                </button>
                <button type="button" class="pick-list__act" aria-label={COPY.inputs.list.remove(name)} onClick={() => onRemove(at)}>
                  ×
                </button>
              </span>
            </li>
          );
        })}
      </ol>
      {asking ? <PanoramaQuestion asking={asking} /> : null}
      {room && !asking ? (
        <DropTarget id={`field-${field.name}`} label={labelOf(field)} many compact={value.length > 0} onRefused={onRefused} onLibrary={onLibrary} onFiles={(files) => onFiles(most === null ? files : files.slice(0, most - value.length))} />
      ) : null}
      <Said field={field} error={error} />
    </div>
  );
}
