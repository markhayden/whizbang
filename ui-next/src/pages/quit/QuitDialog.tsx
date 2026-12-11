// Quit (frames D3b.3 and D3b.3b; plan mU, task B9b; ADR 0041, "Stopping"; O1 P14). The top bar's
// ⋯ › Quit whizbang… asks first, over the page: what quitting does (it stops the playground and
// frees the store), each run still going and where it is, and what quitting now would leave
// (QuitAccounting: the run ends as cancelled and is kept, what it was charged, what it asked
// and has no answer to, held and charged at its most, and that drafts and results stay). Its
// focus starts on the button that keeps playing, so a stray Enter quits nothing; Escape shuts
// it and gives the focus back; Tab stays inside. Once the host has been told and has gone, the
// page says it stopped, what it cancelled, and the command that starts it again, and asks the
// host nothing more. The host's own grace and books do the cancelling and the accounting; a
// terminal's interrupt does the same without the page.
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { ApiError, sentenceFor, type Client } from "../../api/client";
import type { Hello } from "../../api/types";
import { Badge } from "../../components/Badge";
import { useModal } from "../../components/modal";
import { QuitAccounting } from "../../components/QuitAccounting";
import { Wordmark } from "../../components/Wordmark";
import { COPY } from "../../copy/glossary";
import { elapsed } from "../../format";
import { amount } from "../../shell/money";
import { useStored } from "../homepage/StoredPicture";
import { readGoing, type Accounting, type Going } from "./quit";
import "./quit.css";

export interface QuitDialogProps {
  client: Client;
  /** What is going and what it holds; none while it is read. */
  accounting: Accounting | null;
  /** Quit was pressed and the host has not gone yet. */
  quitting?: boolean;
  /** Why the host could not be told, in its words. */
  problem?: string | null;
  now?: number;
  onQuit: () => void;
  onCancel: () => void;
}

function GoingRow({ client, one, now }: { client: Client; one: Going; now: number }) {
  const picture = useStored(client, one.picture, 96);
  const facts = [one.step, COPY.quit.calls(one.answered), COPY.quit.soFar(elapsed(Math.max(0, now - one.started_ms)))].filter(Boolean).join(" · ");
  return (
    <div class="quit-dialog__run">
      <span class="quit-dialog__thumb">{picture ? <img src={picture} alt="" /> : null}</span>
      <span class="quit-dialog__run-words">
        <span class="quit-dialog__run-title">{one.title}</span>
        <span class="quit-dialog__run-facts">{facts}</span>
      </span>
      <Badge kind="running" />
    </div>
  );
}

export function QuitDialog({ client, accounting, quitting = false, problem, now = Date.now(), onQuit, onCancel }: QuitDialogProps) {
  const root = useRef<HTMLElement>(null);
  useModal(root, quitting ? undefined : onCancel, true, ".quit-dialog__safe");
  const count = accounting && !accounting.unread ? accounting.going.length : null;
  // Quit is pressed once, and only once what it would cancel has been read and shown.
  const ready = accounting !== null && !quitting;
  return (
    <div class="quit-dialog__scrim" onClick={quitting ? undefined : onCancel}>
      <section
        ref={root}
        class="quit-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="quit-dialog-title"
        aria-describedby="quit-dialog-said"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div class="quit-dialog__intro">
          <h2 id="quit-dialog-title" class="quit-dialog__title">
            {COPY.quit.ask}
          </h2>
          <p id="quit-dialog-said" class="quit-dialog__said">
            {`${COPY.quit.stops} ${accounting === null ? COPY.quit.reading : accounting.unread ? COPY.quit.unread : COPY.quit.going(count ?? 0)}`}
          </p>
        </div>
        {accounting && accounting.going.length > 0 ? (
          <div class="quit-dialog__body">
            {accounting.going.map((one) => (
              <GoingRow key={one.run} client={client} one={one} now={now} />
            ))}
            <QuitAccounting charged={accounting.charged} calls={COPY.quit.calls(accounting.answered)} outstanding={accounting.held} />
          </div>
        ) : null}
        {problem ? (
          <p class="quit-dialog__problem" role="alert">
            {problem}
          </p>
        ) : null}
        <div class="quit-dialog__foot">
          <span class="quit-dialog__again">
            {`${COPY.quit.again} `}
            <code>{COPY.quit.command}</code>
          </span>
          <button type="button" class="button button--second quit-dialog__safe" onClick={onCancel} disabled={quitting}>
            {count ? COPY.quit.wait : COPY.quit.keep}
          </button>
          <button type="button" class="button quit-dialog__quit" disabled={!ready} onClick={() => ready && onQuit()}>
            {quitting ? COPY.quit.quitting : count ? COPY.quit.cancelAndQuit(count) : COPY.quit.quitNow}
          </button>
        </div>
      </section>
    </div>
  );
}

/** After quitting (D3b.3b): it stopped, what it cancelled and charged, and how to start again. */
export function Stopped({ accounting }: { accounting: Accounting | null }) {
  const [copied, setCopied] = useState(false);
  const going = accounting?.going ?? [];
  const copy = () => {
    navigator.clipboard?.writeText(COPY.quit.command).then(
      () => setCopied(true),
      () => undefined,
    );
  };
  const row = (label: string, value: string, tone = "") => (
    <div class="stopped__row" key={label}>
      <dt>{label}</dt>
      <dd class={tone}>{value}</dd>
    </div>
  );
  return (
    <main class="stopped" aria-labelledby="stopped-title">
      <div class="stopped__body">
        <span class="stopped__mark">
          <Wordmark />
        </span>
        <h1 id="stopped-title" class="stopped__title">
          {COPY.quit.stopped}
        </h1>
        <p class="stopped__said">{COPY.quit.stoppedSaid(going.length)}</p>
        {going.length > 0 && accounting ? (
          <dl class="stopped__rows">
            {row(COPY.quit.cancelled, going.map((one) => one.title).join(", "))}
            {row(COPY.quit.charged, amount(accounting.charged), "stopped__mono")}
            {accounting.held > 0 ? row(COPY.quit.unresolved, COPY.quit.unresolvedSaid(amount(accounting.held)), "stopped__mono stopped__held") : null}
          </dl>
        ) : null}
        <div class="stopped__command">
          <code>{COPY.quit.command}</code>
          <span class="stopped__aside">
            {`${COPY.quit.toStart} · `}
            <button type="button" class="stopped__copy" onClick={copy}>
              {copied ? COPY.quit.copied : COPY.quit.copy}
            </button>
          </span>
        </div>
      </div>
    </main>
  );
}

/** How long the page waits for the host to answer Quit, then for hello, before it asks no more. */
export const QUIT_WAIT_MS = 10_000;

/** A call that has not answered within `ms` is taken as not answered: the host is not there. */
export function within<T>(call: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((done, fail) => {
    const timer = setTimeout(() => fail(new ApiError(0, sentenceFor(0))), ms);
    call.then(
      (value) => {
        clearTimeout(timer);
        done(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        fail(error);
      },
    );
  });
}

type Stage = { stage: "asking" | "quitting" | "quit"; accounting: Accounting | null; problem?: string | null };

/**
 * Quit's state for the app: `ask` opens the dialog and reads what is going; the dialog to lay
 * over the page; and, once the host has gone, the page that says so in place of everything.
 */
export function useQuit(client: Client, hello: Hello | null, waitMs = QUIT_WAIT_MS): { ask: () => void; dialog: preact.ComponentChildren; stopped: preact.ComponentChildren } {
  const [quit, setQuit] = useState<Stage | null>(null);
  // The stage as last set, read by a press before the page has drawn it: a second press does nothing.
  const now = useRef<Stage | null>(null);
  useEffect(() => {
    now.current = quit;
  }, [quit]);
  const ask = useCallback(() => {
    setQuit({ stage: "asking", accounting: null });
    readGoing(client, hello).then(
      (accounting) => setQuit((now) => (now?.stage === "asking" || now?.stage === "quitting" ? { ...now, accounting } : now)),
      () => setQuit((now) => (now && now.accounting === null ? { ...now, accounting: { going: [], charged: 0, answered: 0, held: 0, unread: true } } : now)),
    );
  }, [client, hello]);
  const go = () => {
    const at = now.current;
    if (!at || at.stage !== "asking" || at.accounting === null) return;
    const quitting: Stage = { stage: "quitting", accounting: at.accounting };
    now.current = quitting;
    setQuit(quitting);
    // Once it has quit, nothing said later puts the dialog back.
    const quitted = () => setQuit((was) => (was?.stage === "quitting" ? { stage: "quit", accounting: was.accounting } : was));
    const failed = (error: unknown) =>
      setQuit((was) => (was?.stage === "quitting" ? { stage: "asking", accounting: was.accounting, problem: error instanceof ApiError ? error.message : String(error) } : was));
    within(client.quit(), waitMs).then(quitted, (error: unknown) => {
      // It has quit when it no longer answers hello either, or answers that it is stopping.
      within(client.hello(), waitMs).then(
        () => failed(error),
        (again: unknown) => (again instanceof ApiError && (again.status === 0 || again.status === 503) ? quitted() : failed(error)),
      );
    });
  };
  const dialog =
    quit && quit.stage !== "quit" ? (
      <QuitDialog client={client} accounting={quit.accounting} quitting={quit.stage === "quitting"} problem={quit.problem} onQuit={go} onCancel={() => setQuit((now) => (now?.stage === "asking" ? null : now))} />
    ) : null;
  return { ask, dialog, stopped: quit?.stage === "quit" ? <Stopped accounting={quit.accounting} /> : null };
}
