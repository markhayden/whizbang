// The standard controls (the v0.3 board): checkbox, radio, switch, slider, stepper, select,
// square icon buttons, keys, a measure's tooltip card and a menu. Each is the platform's own
// control under the board's look, so the keyboard and a reader get what they expect.
import type { ComponentChildren } from "preact";

export function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange?: (on: boolean) => void }) {
  return (
    <label class="control">
      <input type="checkbox" class="control__box" checked={checked} onChange={(event) => onChange?.((event.target as HTMLInputElement).checked)} />
      {label}
    </label>
  );
}

export function Radio({ name, label, checked, onPick }: { name: string; label: string; checked: boolean; onPick?: () => void }) {
  return (
    <label class="control">
      <input type="radio" class="control__radio" name={name} checked={checked} onChange={onPick} />
      {label}
    </label>
  );
}

export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange?: (on: boolean) => void }) {
  return (
    <label class="control control--switch">
      {label}
      <input type="checkbox" role="switch" class="control__switch" checked={on} onChange={(event) => onChange?.((event.target as HTMLInputElement).checked)} />
    </label>
  );
}

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  /** The value with its unit, as the field shows it: "4 px". */
  said: string;
  ends: [string, string];
  onChange?: (value: number) => void;
}

export function Slider({ label, value, min, max, said, ends, onChange }: SliderProps) {
  const share = max > min ? (value - min) / (max - min) : 0;
  return (
    <label class="slider">
      <span class="slider__head">
        <span class="slider__label">{label}</span>
        <span class="slider__value">{said}</span>
      </span>
      <input type="range" class="slider__input" min={min} max={max} value={value} aria-valuetext={said} style={{ "--share": `${Math.round(share * 1000) / 10}%` }} onInput={(event) => onChange?.(Number((event.target as HTMLInputElement).value))} />
      <span class="slider__ends">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </span>
    </label>
  );
}

export function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange?: (value: number) => void }) {
  return (
    <div class="stepper-field">
      <span class="stepper-field__label" id={`stepper-${label}`}>
        {label}
      </span>
      <span class="stepper" role="group" aria-labelledby={`stepper-${label}`}>
        <button type="button" class="stepper__step" aria-label={`${label} −`} disabled={value <= min} onClick={() => onChange?.(value - 1)}>
          −
        </button>
        <output class="stepper__value" aria-live="polite">
          {value}
        </output>
        <button type="button" class="stepper__step" aria-label={`${label} +`} disabled={value >= max} onClick={() => onChange?.(value + 1)}>
          +
        </button>
      </span>
    </div>
  );
}

export function Select({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange?: (value: string) => void }) {
  return (
    <label class="select-field">
      <span class="select-field__label">{label}</span>
      <select class="select-field__select" value={value} onChange={(event) => onChange?.((event.target as HTMLSelectElement).value)}>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

/** A square button that shows a mark; `framed` gives it the raised ground. */
export function IconButton({ label, framed, children, onClick }: { label: string; framed?: boolean; children: ComponentChildren; onClick?: () => void }) {
  return (
    <button type="button" class={`icon-button${framed ? " icon-button--framed" : ""}`} aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}

export function Keys({ keys, said }: { keys: string[]; said?: string }) {
  return (
    <span class="keys">
      {keys.map((key) => (
        <kbd class="keys__key" key={key}>
          {key}
        </kbd>
      ))}
      {said ? <span class="keys__said">{said}</span> : null}
    </span>
  );
}

/** A measure's tooltip: its plain name and its code name, then one sentence. */
export function MeasureTip({ name, code, said }: { name: string; code: string; said: string }) {
  return (
    <span class="measure-tip" role="tooltip">
      <span class="measure-tip__title">{`${name} · ${code}`}</span>
      <span class="measure-tip__said">{said}</span>
    </span>
  );
}

export interface MenuLine {
  label: string;
  key?: string;
  danger?: boolean;
  /** A rule above this line. */
  apart?: boolean;
  onPick?: () => void;
}

export function Menu({ label, lines }: { label: string; lines: MenuLine[] }) {
  return (
    <div class="board-menu" role="menu" aria-label={label}>
      {lines.map((line) => (
        <span class="board-menu__group" key={line.label}>
          {line.apart ? <span class="board-menu__rule" aria-hidden="true" /> : null}
          <button type="button" role="menuitem" class={`board-menu__item${line.danger ? " board-menu__item--danger" : ""}`} onClick={line.onPick}>
            <span>{line.label}</span>
            {line.key ? <span class="board-menu__key">{line.key}</span> : null}
          </button>
        </span>
      ))}
    </div>
  );
}
