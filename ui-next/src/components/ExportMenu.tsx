// The report's export menu, open (C1.0, 7; frame D3.4): the page as one file to read or send,
// or the run as a bundle another store can import and replay; each says what it is.
import { COPY } from "../copy/glossary";

export type ExportKind = "page" | "bundle";

export function ExportMenu({ onPick, current = "page" }: { onPick: (kind: ExportKind) => void; current?: ExportKind }) {
  return (
    <div class="export" role="menu">
      {(["page", "bundle"] as const).map((kind) => (
        <button type="button" role="menuitem" class={`export__item${kind === current ? " export__item--current" : ""}`} key={kind} onClick={() => onPick(kind)}>
          <span class="export__title">{COPY.exportMenu[kind].title}</span>
          <span class="export__said">{COPY.exportMenu[kind].said}</span>
        </button>
      ))}
    </div>
  );
}
