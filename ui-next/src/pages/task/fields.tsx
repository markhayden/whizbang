// The task form's fields (frame 01; the v0.3 board's standard controls; C1.0's field error
// state; plan mU, task B2a): each kind of field a descriptor gives, laid out as frame 01 lays
// out a field: its label (with the (i) of a term the glossary has), the control, and under
// it what the field says of a value it refuses. A picture is given by upload, chosen or
// dropped; the library, bindings and 360° are task B2b's.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { artifactPath, IDENTITY, type Client } from "../../api/client";
import type { Picture, TaskField } from "../../api/types";
import { InfoTip } from "../../components/InfoTip";
import { COPY } from "../../copy/glossary";
import { middle } from "../../format";
import { labelOf, readinessMark, type Choice } from "./form";

/** A field's label, the (i) of fill beside a filler's choice (frame 01), and what it says beside it. */
export function FieldHead({ field, id, aside }: { field: TaskField; id?: string; aside?: ComponentChildren }) {
  const fills = field.kind === "backend" && field.capability === "fill";
  return (
    <div class="task-field__head">
      <span class="task-field__label-line">
        <label class="task-field__label" for={id}>
          {labelOf(field)}
        </label>
        {fills ? <InfoTip term="fill" /> : null}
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

export function TextField({ field, value, onChange }: { field: TaskField; value: unknown; onChange: (value: string) => void }) {
  const id = `field-${field.name}`;
  return (
    <div class="task-field">
      <FieldHead field={field} id={id} />
      <input id={id} class="task-field__input" type="text" value={typeof value === "string" ? value : ""} aria-required={field.required ? "true" : undefined} onInput={(event) => onChange((event.currentTarget as HTMLInputElement).value)} />
      <Said field={field} />
    </div>
  );
}

/** A number as typed: what it refuses is said under it and never sent. */
export function NumberField({ field, typed, error, onChange }: { field: TaskField; typed: string; error: string | null; onChange: (typed: string) => void }) {
  const id = `field-${field.name}`;
  const range = typeof field.min === "number" && typeof field.max === "number" ? `${field.min} – ${field.max}` : undefined;
  return (
    <div class={`task-field${error ? " task-field--refused" : ""}`}>
      <FieldHead field={field} id={id} aside={range} />
      <input id={id} class="task-field__input task-field__input--number" type="text" inputMode="decimal" value={typed} aria-invalid={error ? "true" : undefined} aria-describedby={error ? `error-${field.name}` : undefined} onInput={(event) => onChange((event.currentTarget as HTMLInputElement).value)} />
      <Said field={field} error={error} />
    </div>
  );
}

export function ChoiceField({ field, value, onChange }: { field: TaskField; value: unknown; onChange: (value: string) => void }) {
  const id = `field-${field.name}`;
  const choices = Array.isArray(field.choices) ? field.choices : [];
  return (
    <div class="task-field">
      <FieldHead field={field} id={id} />
      <select id={id} class="task-field__select" value={typeof value === "string" ? value : ""} onChange={(event) => onChange((event.currentTarget as HTMLSelectElement).value)}>
        {choices.map((choice) => (
          <option key={choice} value={choice}>
            {choice}
          </option>
        ))}
      </select>
      <Said field={field} />
    </div>
  );
}

export function BooleanField({ field, value, said, onChange }: { field: TaskField; value: unknown; said?: string; onChange: (on: boolean) => void }) {
  return (
    <label class="task-check">
      <input type="checkbox" class="control__box" id={`field-${field.name}`} checked={value === true} onChange={(event) => onChange((event.currentTarget as HTMLInputElement).checked)} />
      <span class="task-check__words">
        <span class="task-check__label">{labelOf(field)}</span>
        {said ?? field.purpose ? <span class="task-check__said">{said ?? field.purpose}</span> : null}
      </span>
    </label>
  );
}

/**
 * A backend's choices, each with its readiness (D4.06): shut, the choice picked with its
 * dot and its words; open, every choice as a row, which can be picked whether or not it is
 * ready: Run then says what is missing.
 */
export function BackendField({ field, choices, value, onChange }: { field: TaskField; choices: Choice[]; value: unknown; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const picked = choices.find((choice) => choice.value === value) ?? choices[0];
  const id = `field-${field.name}`;
  const mark = (choice: Choice) => readinessMark(choice.readiness, choice.size);
  return (
    <div class="task-field">
      <FieldHead field={field} id={id} />
      <button type="button" id={id} class="task-choice" aria-expanded={open} aria-controls={`${id}-choices`} onClick={() => setOpen(!open)}>
        <span class={`task-choice__dot task-dot--${picked ? mark(picked).tone : "muted"}`} aria-hidden="true" />
        <span class="task-choice__name">{picked?.label ?? "—"}</span>
        {picked ? <span class={`task-choice__mark task-mark--${mark(picked).tone}`}>{mark(picked).text}</span> : null}
        <span class="task-choice__open" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <div class="task-choices" id={`${id}-choices`} role="radiogroup" aria-label={labelOf(field)}>
          {choices.map((choice) => (
            <label class={`task-choices__row${choice.value === value ? " task-choices__row--on" : ""}`} key={choice.value} title={choice.why}>
              <input
                class="visually-hidden"
                type="radio"
                name={id}
                value={choice.value}
                checked={choice.value === value}
                onChange={() => {
                  onChange(choice.value);
                  setOpen(false);
                }}
              />
              <span class={`task-choice__dot task-dot--${mark(choice).tone}`} aria-hidden="true" />
              <span class="task-choice__name">{choice.label}</span>
              <span class={`task-choice__mark task-mark--${mark(choice).tone}`}>{mark(choice).text}</span>
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** A picture's small copy, read from the host while it is on screen. */
export function PictureThumb({ client, id }: { client: Client; id: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!IDENTITY.test(id)) return;
    const controller = new AbortController();
    client.blobUrl(artifactPath(id, 96), controller.signal).then(
      (url) => setSrc(url),
      () => setSrc(null),
    );
    return () => controller.abort();
  }, [client, id]);
  return <span class="task-picture__thumb">{src ? <img src={src} alt="" /> : null}</span>;
}

/** The kinds of picture a field takes: what the chooser offers, and what a drop is held to. */
const TAKEN = ["image/png", "image/jpeg"];

/** The files a drop or a choice gives that are pictures a field takes. */
export function picturesOf(files: File[]): File[] {
  return files.filter((file) => TAKEN.includes(file.type));
}

/**
 * Where a file is chosen or dropped; each picture is handed on, and a drop of anything else
 * is refused on the page (the chooser's `accept` does not hold a drop to it).
 */
function Upload({ id, label, many, error, onFiles, onRefused, children }: { id: string; label: string; many?: boolean; error?: string; onFiles: (files: File[]) => void; onRefused: (said: string) => void; children: ComponentChildren }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      class={`task-picture__empty${over ? " task-picture__empty--over" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const dropped = Array.from(event.dataTransfer?.files ?? []);
        const files = picturesOf(dropped);
        if (files.length > 0) onFiles(many ? files : files.slice(0, 1));
        else if (dropped.length > 0) onRefused(COPY.form.picture.notPicture);
      }}
    >
      <button type="button" class="task-picture__choose" aria-label={COPY.form.picture.chooseFor(label)} aria-describedby={error} onClick={() => input.current?.click()}>
        {children}
      </button>
      <span class="task-picture__drop">{COPY.form.picture.drop}</span>
      <input
        ref={input}
        id={id}
        class="visually-hidden"
        type="file"
        accept={TAKEN.join(",")}
        multiple={many}
        tabIndex={-1}
        aria-label={label}
        onChange={(event) => {
          const chosen = Array.from((event.currentTarget as HTMLInputElement).files ?? []);
          (event.currentTarget as HTMLInputElement).value = "";
          const files = picturesOf(chosen);
          if (files.length > 0) onFiles(files);
          else if (chosen.length > 0) onRefused(COPY.form.picture.notPicture);
        }}
      />
    </div>
  );
}

function PictureRow({ client, id, picture, onRemove }: { client: Client; id: string; picture?: Picture; onRemove: () => void }) {
  return (
    <div class="task-picture__set" data-picture={id}>
      <PictureThumb client={client} id={id} />
      <span class="task-picture__words">
        <span class="task-picture__name">{picture?.name || middle(id, 20)}</span>
        {picture?.width && picture.height ? <span class="task-picture__size">{COPY.form.picture.size(picture.width, picture.height)}</span> : null}
      </span>
      <button type="button" class="task-picture__remove" onClick={onRemove}>
        {COPY.form.picture.remove}
      </button>
    </div>
  );
}

/** One picture, given by upload; shown by its name and size once it is given. */
export function PictureField({ field, client, value, pictures, error, onFiles, onRefused, onClear }: { field: TaskField; client: Client; value: unknown; pictures: Record<string, Picture>; error?: string | null; onFiles: (files: File[]) => void; onRefused: (said: string) => void; onClear: () => void }) {
  const id = typeof value === "string" && value !== "" ? value : null;
  return (
    <div class="task-field task-picture">
      <FieldHead field={field} id={`field-${field.name}`} />
      {id ? (
        <PictureRow client={client} id={id} picture={pictures[id]} onRemove={onClear} />
      ) : (
        <Upload id={`field-${field.name}`} label={labelOf(field)} error={error ? `error-${field.name}` : undefined} onFiles={onFiles} onRefused={onRefused}>
          {COPY.form.picture.choose}
        </Upload>
      )}
      <Said field={field} error={error} />
    </div>
  );
}

/** A list of pictures in order, held to the port's count; ordering is task B2b's. */
export function PicturesField({ field, client, value, pictures, error, onFiles, onRefused, onRemove }: { field: TaskField; client: Client; value: string[]; pictures: Record<string, Picture>; error?: string | null; onFiles: (files: File[]) => void; onRefused: (said: string) => void; onRemove: (at: number) => void }) {
  const most = field.count?.max ?? null;
  const room = most === null || value.length < most;
  return (
    <div class="task-field task-picture">
      <FieldHead field={field} id={`field-${field.name}`} aside={most === null ? undefined : COPY.form.picture.count(value.length, most)} />
      {value.map((id, at) => (
        <PictureRow key={`${id}:${at}`} client={client} id={id} picture={pictures[id]} onRemove={() => onRemove(at)} />
      ))}
      {room ? (
        <Upload id={`field-${field.name}`} label={labelOf(field)} many error={error ? `error-${field.name}` : undefined} onRefused={onRefused} onFiles={(files) => onFiles(most === null ? files : files.slice(0, most - value.length))}>
          {value.length === 0 ? COPY.form.picture.choose : COPY.form.picture.add}
        </Upload>
      ) : null}
      <Said field={field} error={error} />
    </div>
  );
}

/** Any other artifact: shown as given (from a draft, Run again or Send to); picking it is task B2b's. */
export function ArtifactField({ field, value, onClear }: { field: TaskField; value: unknown; onClear: () => void }) {
  const ids = Array.isArray(value) ? value.filter((one): one is string => typeof one === "string") : typeof value === "string" && value !== "" ? [value] : [];
  return (
    <div class="task-field">
      <FieldHead field={field} id={`field-${field.name}`} aside={field.artifact ?? undefined} />
      {ids.length > 0 ? (
        <div class="task-picture__set" id={`field-${field.name}`}>
          <span class="task-picture__words">
            {ids.map((id) => (
              <span class="task-picture__size" key={id}>
                {middle(id, 24)}
              </span>
            ))}
          </span>
          <button type="button" class="task-picture__remove" onClick={onClear}>
            {COPY.form.artifact.clear}
          </button>
        </div>
      ) : (
        <p class="task-field__empty" id={`field-${field.name}`}>
          {COPY.form.artifact.empty}
        </p>
      )}
      <Said field={field} />
    </div>
  );
}
