// The run page's More (plan mU, task B9b; carried from the old result's More menu, which task
// B4b left for this task): Pin as baseline, Compare with baseline once a baseline of the same
// task is pinned (frame D3.7), and Save as example…, which names the run's pictures and
// settings and keeps them (frame D3b.1). Saving runs nothing; the dialog says so. Task B9a's
// Replay… and Bundle this run… (frames 05a and D3.8) share this one menu, each opening its
// dialog over the page. The menu shuts on Escape and on a press outside it, giving the focus
// back to More.
import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError, type Client } from "../../api/client";
import { readPin, savePin, type Pin } from "../../api/compare";
import { localStore } from "../../api/drafts";
import type { RunRecordView } from "../../api/resume";
import { EXAMPLE_NAME_LIMIT, EXAMPLE_NOTES_LIMIT, saveExample } from "../../api/examples";
import { Button } from "../../components/Button";
import { useModal } from "../../components/modal";
import { COPY } from "../../copy/glossary";
import { hrefOf } from "../../shell/routes";
import { pinOffers } from "../compare/compare";
import { BundleDialog } from "../bundles/BundleDialog";
import { ReplayDialog } from "../replay/ReplayDialog";
import "../bundles/bundles.css";

export interface RunMoreProps {
  client: Client;
  record: RunRecordView;
  /** The run's task, as a person reads it; a new example's name starts from it. */
  title: string;
  /** Where the page goes: the replay's own run. */
  go: (href: string) => void;
}

export function RunMore({ client, record, title, go }: RunMoreProps) {
  const run = record.run;
  const action = record.action;
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"replay" | "bundle" | null>(null);
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState<{ words: string; examples?: boolean } | null>(null);
  const [pin, setPin] = useState<Pin | null>(() => readPin(localStore()));
  const wrap = useRef<HTMLSpanElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      more.current?.focus();
    };
    const press = (event: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", press);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", press);
    };
  }, [open]);
  const offers = pinOffers(pin, run, action);
  const pinIt = () => {
    if (!action) return;
    const pinned = { run, action };
    savePin(localStore(), pinned);
    setPin(pinned);
    setOpen(false);
    setSaid({ words: COPY.runMore.pinned });
  };
  return (
    <span class="run-more" ref={wrap}>
      <button type="button" ref={more} class="button button--second" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {`${COPY.runMore.label} ▾`}
      </button>
      {open ? (
        <span class="menu run-more__menu" role="menu">
          {offers.pin && action ? (
            <button type="button" class="menu__item menu__item--action" role="menuitem" onClick={pinIt}>
              {COPY.runMore.pin}
            </button>
          ) : null}
          {offers.compare ? (
            <a class="menu__item" role="menuitem" href={offers.compare} onClick={() => setOpen(false)}>
              {COPY.runMore.compare}
            </a>
          ) : null}
          <button
            type="button"
            class="menu__item menu__item--action"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setSaving(true);
            }}
          >
            {COPY.runMore.save}
          </button>
          <button
            type="button"
            class="menu__item menu__item--action"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setDialog("replay");
            }}
          >
            {COPY.replayRun.menu}
          </button>
          <button
            type="button"
            class="menu__item menu__item--action"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setDialog("bundle");
            }}
          >
            {COPY.replayRun.bundle}
          </button>
        </span>
      ) : null}
      {dialog === "replay" ? (
        <div class="bundles-scrim">
          <ReplayDialog
            client={client}
            run={run}
            title={title}
            again={record.again ?? null}
            onCancel={() => setDialog(null)}
            onStarted={(replay) => {
              setDialog(null);
              go(`#/run/${encodeURIComponent(replay)}`);
            }}
          />
        </div>
      ) : null}
      {dialog === "bundle" ? (
        <div class="bundles-scrim">
          <BundleDialog client={client} run={run} onClose={() => setDialog(null)} />
        </div>
      ) : null}
      {said ? (
        <span class="run-more__said" role="status">
          {said.words}
          {said.examples ? (
            <a class="run-more__link" href={hrefOf({ name: "examples" })}>
              {COPY.saveExample.see}
            </a>
          ) : null}
        </span>
      ) : null}
      {saving ? (
        <SaveExample
          client={client}
          run={run}
          title={title}
          onClose={() => setSaving(false)}
          onSaved={(name) => {
            setSaving(false);
            setSaid({ words: COPY.saveExample.saved(name), examples: true });
          }}
        />
      ) : null}
    </span>
  );
}

/** Save as example: a name (up to 80), notes (up to 2,000), and what saving does. Modal. */
export function SaveExample({ client, run, title, onClose, onSaved }: { client: Client; run: string; title: string; onClose: () => void; onSaved: (name: string) => void }) {
  const [name, setName] = useState(title.slice(0, EXAMPLE_NAME_LIMIT));
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  useModal(root, onClose, true, "input");
  const length = Array.from(name).length;
  const ok = name.trim().length > 0 && length <= EXAMPLE_NAME_LIMIT && Array.from(notes).length <= EXAMPLE_NOTES_LIMIT;
  const save = (event?: Event) => {
    event?.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    setProblem(null);
    saveExample(client, run, name.trim(), notes).then(
      (saved) => onSaved(saved.given?.name ?? name.trim()),
      (error: unknown) => {
        setBusy(false);
        setProblem(error instanceof ApiError ? error.message : String(error));
      },
    );
  };
  return (
    <div class="save-example__scrim" onClick={onClose}>
      <section ref={root} class="save-example" role="dialog" aria-modal="true" aria-labelledby="save-example-title" onClick={(event) => event.stopPropagation()}>
        <form onSubmit={save}>
          <h2 id="save-example-title" class="save-example__title">
            {COPY.saveExample.title}
          </h2>
          <p class="save-example__said">{COPY.saveExample.said}</p>
          <label class="save-example__field">
            <span class="save-example__label">
              {COPY.saveExample.name}
              <span class="save-example__count">{COPY.saveExample.count(length, EXAMPLE_NAME_LIMIT)}</span>
            </span>
            <input class="save-example__input" value={name} maxLength={EXAMPLE_NAME_LIMIT} onInput={(event) => setName((event.target as HTMLInputElement).value)} />
          </label>
          <label class="save-example__field">
            <span class="save-example__label">{COPY.saveExample.notes}</span>
            <textarea class="save-example__input save-example__notes" value={notes} maxLength={EXAMPLE_NOTES_LIMIT} rows={3} onInput={(event) => setNotes((event.target as HTMLTextAreaElement).value)} />
          </label>
          {problem ? (
            <p class="save-example__problem" role="alert">
              {problem}
            </p>
          ) : null}
          <div class="save-example__buttons">
            <Button onClick={onClose}>{COPY.saveExample.cancel}</Button>
            <button type="submit" class="button button--main" disabled={!ok} aria-disabled={busy ? "true" : undefined}>
              {busy ? COPY.saveExample.saving : COPY.saveExample.save}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
