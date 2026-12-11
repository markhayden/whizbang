// A result's ⋯ (plan mU, task B9a; frames 05a and D3.8): Replay…, which replays the run
// offline or live with its cost reviewed, and Bundle this run…, which writes it as one file
// another playground imports. Each opens its dialog over the page.
import { useEffect, useRef, useState } from "preact/hooks";
import type { Client } from "../../api/client";
import type { RunRecordView } from "../../api/resume";
import { COPY } from "../../copy/glossary";
import { BundleDialog } from "../bundles/BundleDialog";
import { ReplayDialog } from "./ReplayDialog";
import "../bundles/bundles.css";

export interface RunMoreProps {
  client: Client;
  record: RunRecordView;
  /** The run's task, as a person reads it. */
  title: string;
  /** Where the page goes: the replay's own run. */
  go: (href: string) => void;
}

export function RunMore({ client, record, title, go }: RunMoreProps) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"replay" | "bundle" | null>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const pick = (which: "replay" | "bundle") => {
    setOpen(false);
    setDialog(which);
  };
  return (
    <span class="run-more" ref={wrap}>
      <button type="button" class="button button--second run-more__button" aria-label={COPY.replayRun.more} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        ⋯
      </button>
      {open ? (
        <span class="menu run-more__menu" role="menu" aria-label={COPY.replayRun.more}>
          <button type="button" class="menu__item run-more__item" role="menuitem" onClick={() => pick("replay")}>
            {COPY.replayRun.menu}
          </button>
          <button type="button" class="menu__item run-more__item" role="menuitem" onClick={() => pick("bundle")}>
            {COPY.replayRun.bundle}
          </button>
        </span>
      ) : null}
      {dialog === "replay" ? (
        <div class="bundles-scrim">
          <ReplayDialog
            client={client}
            run={record.run}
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
          <BundleDialog client={client} run={record.run} onClose={() => setDialog(null)} />
        </div>
      ) : null}
    </span>
  );
}
