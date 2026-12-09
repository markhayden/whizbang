// Approving a recipient (C1.0, 5; frame D3.5b): who it is and why it is asked, its address and
// what uses it (and any more facts the review names, such as its account), the classes it
// may receive, each a box to tick, a sentence on what unticking one does, the config file the
// approval is saved to, and Not now or Approve. The page that opens it lays it over itself
// and keeps the focus in it.
import { useState } from "preact/hooks";
import { COPY } from "../copy/glossary";
import type { DataClass } from "./Recipients";

export interface ApproveDialogProps {
  recipient: string;
  /** Why it is asked, in plain words. */
  said: string;
  address: string;
  usedBy: string;
  /** Further lines of the review, after the address and its use. */
  facts?: Array<{ label: string; value: string }>;
  /** The classes asked for, each ticked or not. */
  classes: Array<{ name: DataClass; on: boolean }>;
  /** What unticking one does: "A check needs all four. …". */
  note: string;
  /** The config file it is saved to: "session.toml". */
  file: string;
  onToggle?: (name: DataClass) => void;
  onCancel?: () => void;
  onApprove?: () => void;
}

let made = 0;

export function ApproveDialog({ recipient, said, address, usedBy, facts = [], classes, note, file, onToggle, onCancel, onApprove }: ApproveDialogProps) {
  const [id] = useState(() => `approve-${(made += 1)}`);
  const lines = [{ label: COPY.approve.address, value: address, mono: true }, { label: COPY.approve.usedBy, value: usedBy, mono: false }, ...facts.map((fact) => ({ ...fact, mono: true }))];
  return (
    <section class="approve" role="dialog" aria-labelledby={`${id}-title`}>
      <div class="approve__intro">
        <h2 class="approve__title" id={`${id}-title`}>
          {COPY.approve.title(recipient)}
        </h2>
        <p class="approve__said">{said}</p>
      </div>
      <dl class="approve__facts">
        {lines.map((line) => (
          <div class="approve__fact" key={line.label}>
            <dt>{line.label}</dt>
            <dd class={line.mono ? "approve__mono" : undefined}>{line.value}</dd>
          </div>
        ))}
      </dl>
      <fieldset class="approve__classes">
        <legend class="approve__legend">{COPY.approve.receives}</legend>
        {classes.map((one) => (
          <label class="approve__class" key={one.name}>
            <input type="checkbox" class="approve__box" checked={one.on} onChange={() => onToggle?.(one.name)} />
            <span>
              {COPY.classes[one.name].title} <span class="approve__muted">· {COPY.classes[one.name].said}</span>
            </span>
          </label>
        ))}
        <p class="approve__note">{note}</p>
      </fieldset>
      <footer class="approve__foot">
        <span class="approve__file">{COPY.approve.savedTo(file)}</span>
        <span class="approve__buttons">
          <button type="button" class="button button--second" onClick={onCancel}>
            {COPY.approve.notNow}
          </button>
          <button type="button" class="button button--main" onClick={onApprove}>
            {COPY.approve.approve(recipient)}
          </button>
        </span>
      </footer>
    </section>
  );
}
