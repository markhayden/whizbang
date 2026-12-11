// Bundle this run… (plan mU, task B9a; frames 05a and D3.6; O1-75): what the bundle would
// hold and about how large it is, before it is written; then, once written, the exact size
// of the file the browser was handed. It holds no key, token or endpoint (ADR 0048).
import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError, type Client } from "../../api/client";
import { useModal } from "../../components/modal";
import { COPY } from "../../copy/glossary";
import { bundleAbout, bundleRun, saveFile, sizeWords, type BundleAbout } from "./bundling";

export interface BundleDialogProps {
  client: Client;
  run: string;
  onClose: () => void;
}

export function BundleDialog({ client, run, onClose }: BundleDialogProps) {
  const [about, setAbout] = useState<BundleAbout | null>(null);
  const [written, setWritten] = useState<{ name: string; size: number } | null>(null);
  const [writing, setWriting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  useModal(root, onClose, true, ".bundle-dialog__foot .button--main");
  useEffect(() => {
    let live = true;
    bundleAbout(client, run).then(
      (answer) => live && setAbout(answer),
      (error: unknown) => live && setProblem(error instanceof ApiError ? error.message : String(error)),
    );
    return () => {
      live = false;
    };
  }, [client, run]);
  const write = () => {
    if (writing) return;
    setWriting(true);
    setProblem(null);
    bundleRun(client, run).then(
      (blob) => {
        const name = `${run}.whizbang-bundle`;
        saveFile(blob, name);
        setWriting(false);
        setWritten({ name, size: blob.size });
      },
      (error: unknown) => {
        setWriting(false);
        setProblem(error instanceof ApiError ? error.message : String(error));
      },
    );
  };
  // Before it is written, the size is about the sum of what the store holds of the run;
  // once written, it is the file's.
  const line = written
    ? COPY.bundles.dialog.written(written.name, sizeWords(written.size))
    : about
      ? COPY.bundles.dialog.about(sizeWords(about.about_bytes, true), about.runs, about.pictures, about.outputs)
      : COPY.bundles.dialog.reading;
  return (
    <section ref={root} class="bundle-dialog" role="dialog" aria-modal="true" aria-labelledby="bundle-dialog-title" tabIndex={-1}>
      <h2 class="bundle-dialog__title" id="bundle-dialog-title">
        {COPY.bundles.dialog.title(run)}
      </h2>
      <p class={`bundle-dialog__line${written ? " bundle-dialog__line--written" : ""}`} role="status">
        {line}
      </p>
      <p class="bundle-dialog__said">{COPY.bundles.dialog.never}</p>
      {problem ? (
        <p class="replay-dialog__why" role="alert">
          {problem}
        </p>
      ) : null}
      <footer class="bundle-dialog__foot">
        <button type="button" class="button button--second" onClick={onClose}>
          {COPY.bundles.dialog.close}
        </button>
        {written ? null : (
          <button type="button" class="button button--main" disabled={writing || !about} aria-busy={writing ? "true" : undefined} onClick={write}>
            {writing ? COPY.bundles.dialog.writing : COPY.bundles.dialog.download}
          </button>
        )}
      </footer>
    </section>
  );
}
