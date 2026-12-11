// Where a bundle is dropped (C1.0, 4; frame D3.6): a file dragged over it lights it, and one
// dropped on it, or chosen from Choose a file…, is handed on; nothing is imported until its
// contents have been shown.
import { useEffect, useRef, useState } from "preact/hooks";
import { COPY } from "../copy/glossary";

export function DropZone({ onFiles, over: overAtFirst = false }: { onFiles: (files: File[]) => void; over?: boolean }) {
  const [over, setOver] = useState(overAtFirst);
  const zone = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const take = (list: FileList | File[] | null | undefined) => {
    const files = Array.from(list ?? []);
    if (files.length > 0) onFiles(files);
  };
  // Listened to by name, as the browser names the events: drag over, leave, drop.
  useEffect(() => {
    const element = zone.current;
    if (!element) return;
    const dragOver = (event: Event) => {
      event.preventDefault();
      setOver(true);
    };
    const leave = () => setOver(false);
    const drop = (event: Event) => {
      event.preventDefault();
      setOver(false);
      take((event as DragEvent).dataTransfer?.files);
    };
    element.addEventListener("dragover", dragOver);
    element.addEventListener("dragleave", leave);
    element.addEventListener("drop", drop);
    return () => {
      element.removeEventListener("dragover", dragOver);
      element.removeEventListener("dragleave", leave);
      element.removeEventListener("drop", drop);
    };
  });
  return (
    <div class={`drop${over ? " drop--over" : ""}`} ref={zone}>
      <span class="drop__mark">
        <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 4v11" class="drop__glyph" />
          <path d="M7 10l5 5 5-5" class="drop__glyph" />
          <path d="M4 19h16" class="drop__glyph" />
        </svg>
      </span>
      <div class="drop__words">
        <span class="drop__title">{COPY.drop.title}</span>
        <span class="drop__said">{COPY.drop.said}</span>
      </div>
      <button type="button" class="drop__choose" onClick={() => input.current?.click()}>
        {COPY.drop.choose}
      </button>
      <input ref={input} class="visually-hidden" type="file" accept=".whizbang-bundle" tabIndex={-1} aria-label={COPY.drop.choose} onChange={(event) => take((event.currentTarget as HTMLInputElement).files)} />
    </div>
  );
}
