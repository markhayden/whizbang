// Approving a recipient (C1.0, 5; frame D3.5b): who it is and why it is asked, its address and
// what uses it (and any more facts the review names, such as its account and where it
// forwards), the classes it may receive, a sentence on what they mean, the runs going, the
// config file the approval is saved to, and Not now or Approve. A box is one to tick only
// when the page takes a toggle; without one the classes are what the approval sets, shown
// ticked and fixed. Modal (the page's use), it is aria-modal, keeps the focus inside, shuts
// on Escape and gives the focus back to its opener (src/components/modal.ts). A refusal is
// said in the host's own words; given `onAgain`, its button asks for a fresh review.
import { useEffect, useRef, useState } from "preact/hooks";
import { COPY } from "../copy/glossary";
import { useModal } from "./modal";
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
  /** What the classes mean: "A check needs all four. …". */
  note: string;
  /** The runs going and what the change does to them. */
  going?: string;
  /** The config file it is saved to: "session.toml". */
  file: string;
  /** Laid over the page: aria-modal, the focus kept inside, Escape shuts it. */
  modal?: boolean;
  /** The host's words for a refusal of the confirmation. */
  problem?: string;
  /** Sent, waiting for the host. */
  busy?: boolean;
  /** The title and the main button's words, when not an approval's (a revoke's). */
  title?: string;
  confirm?: string;
  onToggle?: (name: DataClass) => void;
  onCancel?: () => void;
  onApprove?: () => void;
  /** After a refusal: ask for a fresh review. */
  onAgain?: () => void;
}

let made = 0;

export function ApproveDialog(props: ApproveDialogProps) {
  const { recipient, said, address, usedBy, facts = [], classes, note, going, file, modal = false, problem, busy = false, onToggle, onCancel, onApprove, onAgain } = props;
  const [id] = useState(() => `approve-${(made += 1)}`);
  const root = useRef<HTMLElement>(null);
  useModal(root, onCancel, modal, ".approve__buttons .button--main");
  // While the host is asked, the main button is off and the focus waits on Not now (or falls
  // out, from a button that turned off); once the main button can be pressed, the focus goes
  // to it, unless the reader has moved it to something else of the dialog's.
  const waited = useRef(busy);
  useEffect(() => {
    if (!modal) return;
    if (busy) {
      waited.current = true;
      return;
    }
    if (!waited.current) return;
    waited.current = false;
    const dialog = root.current;
    const main = dialog?.querySelector<HTMLElement>(".approve__buttons .button--main");
    const at = document.activeElement;
    if (main && dialog && (!dialog.contains(at) || at === dialog || at?.classList.contains("button--second"))) main.focus();
  }, [modal, busy]);
  const lines = [{ label: COPY.approve.address, value: address, mono: true }, { label: COPY.approve.usedBy, value: usedBy, mono: false }, ...facts.map((fact) => ({ ...fact, mono: true }))];
  const again = Boolean(problem && onAgain);
  return (
    <section
      ref={root}
      class={`approve${modal ? " approve--modal" : ""}`}
      role="dialog"
      aria-modal={modal ? "true" : undefined}
      aria-labelledby={`${id}-title`}
      tabIndex={modal ? -1 : undefined}
    >
      <div class="approve__intro">
        <h2 class="approve__title" id={`${id}-title`}>
          {props.title ?? COPY.approve.title(recipient)}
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
        {classes.length > 0 ? <legend class="approve__legend">{COPY.approve.receives}</legend> : null}
        {classes.map((one) => (
          <label class={onToggle ? "approve__class" : "approve__class approve__class--fixed"} key={one.name}>
            <input type="checkbox" class="approve__box" checked={one.on} disabled={!onToggle} onChange={() => onToggle?.(one.name)} />
            <span>
              {COPY.classes[one.name].title} <span class="approve__muted">· {COPY.classes[one.name].said}</span>
            </span>
          </label>
        ))}
        <p class="approve__note">{note}</p>
        {going ? <p class="approve__going">{going}</p> : null}
      </fieldset>
      {problem ? (
        <p class="approve__problem" role="alert">
          {problem}
        </p>
      ) : null}
      <footer class="approve__foot">
        <span class="approve__file">{COPY.approve.savedTo(file)}</span>
        <span class="approve__buttons">
          <button type="button" class="button button--second" onClick={onCancel}>
            {COPY.approve.notNow}
          </button>
          <button type="button" class="button button--main" disabled={busy} onClick={again ? onAgain : onApprove}>
            {again ? COPY.approve.again : (props.confirm ?? COPY.approve.approve(recipient))}
          </button>
        </span>
      </footer>
    </section>
  );
}
