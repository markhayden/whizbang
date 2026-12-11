// The task form's fields (frame 01; the v0.3 board's standard controls; C1.0's field error
// state; plan mU, task B2a): each kind of field a descriptor gives, laid out as frame 01 lays
// out a field: its label (with the (i) of a term the glossary has), the control, and under
// it what the field says of a value it refuses. The picture, list and binding fields are task
// B2b's (./inputs/). A value a field cannot offer as one of its choices (a draft's, or one
// sent from a run) is shown as it is, never as another choice, since it is what is sent.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { artifactPath, IDENTITY, type Client } from "../../api/client";
import type { TaskField } from "../../api/types";
import { InfoTip } from "../../components/InfoTip";
import { COPY } from "../../copy/glossary";
import { labelOf, readinessMark, type Choice } from "./form";

/** A field's label, the (i) of fill beside a filler's choice (frame 01), and what it says beside it. */
export function FieldHead({ field, id, aside, from }: { field: TaskField; id?: string; aside?: ComponentChildren; from?: boolean }) {
  const fills = field.kind === "backend" && field.capability === "fill";
  return (
    <div class="task-field__head">
      <span class="task-field__label-line">
        <label class="task-field__label" for={id}>
          {labelOf(field)}
        </label>
        {fills ? <InfoTip term="fill" /> : null}
        {from ? <span class="pick-from">{COPY.inputs.fromRun}</span> : null}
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

/** What a text field shows of a value: text as it is, anything else a draft gave it written out, since it is sent as it is. */
export function shownText(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

export function TextField({ field, value, from, onChange }: { field: TaskField; value: unknown; from?: boolean; onChange: (value: string) => void }) {
  const id = `field-${field.name}`;
  return (
    <div class="task-field">
      <FieldHead field={field} id={id} from={from} />
      <input id={id} class="task-field__input" type="text" value={shownText(value)} aria-required={field.required ? "true" : undefined} onInput={(event) => onChange((event.currentTarget as HTMLInputElement).value)} />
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
  const offered = Array.isArray(field.choices) ? field.choices : [];
  // A value it does not offer is shown as itself, first, never as another choice.
  const choices = typeof value === "string" && value !== "" && !offered.includes(value) ? [value, ...offered] : offered;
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
  // A value the choices do not hold (a draft's, a backend this config lacks) is shown as it
  // is, not ready, never as another choice: it is what the call sends.
  const stray: Choice | null = typeof value === "string" && value !== "" && !choices.some((choice) => choice.value === value) ? { value, label: value, readiness: "other", why: COPY.form.cannot } : null;
  const picked = stray ?? choices.find((choice) => choice.value === value) ?? choices[0];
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
          {(stray ? [stray, ...choices] : choices).map((choice) => (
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
