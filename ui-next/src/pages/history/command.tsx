// Copy command (plan mU, task B7; frames D3.3's hovered row and D3.4's head; carried from the
// old result screen's More menu): the command line that makes a saved run's call again, asked
// of the host (`GET /api/runs/{id}/command`), written to the clipboard when the page may, and
// shown either way so it can be selected; with a note when the config has changed since the
// run, since the command runs under the config as it is now. Every word of it is text.
import { useRef, useState } from "preact/hooks";
import { ApiError, type Client } from "../../api/client";
import { COPY } from "../../copy/glossary";
import { commandOf, type CommandView } from "./calls";

export interface Copied {
  run: string;
  view: CommandView | null;
  /** Copied, or the way to copy it by hand, or why it could not be had. */
  said: string;
  problem?: boolean;
}

/** The command of a run, asked for, copied and kept to show; one run's at a time. */
export function useCopyCommand(client: Client, clipboard: Pick<Clipboard, "writeText"> | undefined = typeof navigator === "undefined" ? undefined : navigator.clipboard) {
  const [copied, setCopied] = useState<Copied | null>(null);
  const asking = useRef(0);
  const copy = (run: string) => {
    const mine = (asking.current += 1);
    setCopied({ run, view: null, said: "" });
    commandOf(client, run).then(
      (view) => {
        if (mine !== asking.current) return;
        setCopied({ run, view, said: "" });
        let wrote: Promise<void>;
        try {
          wrote = clipboard?.writeText ? clipboard.writeText(view.command) : Promise.reject(new Error("no clipboard"));
        } catch (error) {
          // A clipboard that throws rather than refuses: the command is shown to copy by hand.
          wrote = Promise.reject(error);
        }
        wrote.then(
          () => mine === asking.current && setCopied({ run, view, said: COPY.command.copied }),
          () => mine === asking.current && setCopied({ run, view, said: COPY.command.select }),
        );
      },
      (error: unknown) => mine === asking.current && setCopied({ run, view: null, said: error instanceof ApiError ? error.message : String(error), problem: true }),
    );
  };
  const close = () => {
    asking.current += 1;
    setCopied(null);
  };
  return { copied, copy, close };
}

/** The command shown, with what became of it and the config's note. */
export function CommandShown({ copied, onClose }: { copied: Copied; onClose: () => void }) {
  return (
    <div class="command" role="group" aria-label={COPY.command.label}>
      {copied.view ? (
        <pre class="command__text" aria-label={COPY.command.label}>
          {copied.view.command}
        </pre>
      ) : null}
      <div class="command__foot">
        <p class={copied.problem ? "command__said command__said--problem" : "command__said"} role={copied.problem ? "alert" : "status"}>
          {copied.said}
        </p>
        <button type="button" class="command__close" onClick={onClose}>
          {COPY.command.close}
        </button>
      </div>
      {copied.view?.config_changed ? <p class="command__note">{COPY.command.configChanged}</p> : null}
    </div>
  );
}
