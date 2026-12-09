// The menu the top bar's kit chip opens (the v0.3 board's top bar: "kit ▸ task"): every kit
// with its line and its key (⌘1 to ⌘9 on a Mac, Ctrl+1 to Ctrl+9 elsewhere, as
// src/shell/keys.ts takes them), the current one marked, and Home with ⌘0 at its foot. The
// board draws the chip's caret but not the menu, so it is drawn as the ⋯ menu is.
import { COPY } from "../copy/glossary";
import type { Tone } from "./kitTone";

export interface MenuKit {
  id: string;
  name: string;
  line: string;
  tone: Tone;
}

/** The key that opens the kit at this place in the list; the tenth and later have none. */
export function kitKey(index: number, mac = true): string | undefined {
  if (index < 0 || index > 8) return undefined;
  return `${mac ? "⌘" : "Ctrl+"}${index + 1}`;
}

export interface KitMenuProps {
  kits: MenuKit[];
  current?: string;
  /** What switching keeps, said on every kit but the current one: "same picture stays open". */
  note?: string;
  mac?: boolean;
  onPick: (id: string) => void;
  onHome: () => void;
}

export function KitMenu({ kits, current, note, mac = true, onPick, onHome }: KitMenuProps) {
  return (
    <div class="kit-menu" role="menu" aria-label={COPY.kitMenu.label}>
      {kits.map((kit, index) => (
        <button type="button" role="menuitem" class={`kit-menu__item${kit.id === current ? " kit-menu__item--current" : ""}`} aria-current={kit.id === current ? "true" : undefined} key={kit.id} onClick={() => onPick(kit.id)}>
          <span class={`kit-menu__tone tone--${kit.tone}`} />
          <span class="kit-menu__words">
            <span class="kit-menu__name">{kit.name}</span>
            <span class="kit-menu__line">{kit.id === current ? `${kit.line} · ${COPY.kitMenu.current}` : note ? `${kit.line} · ${note}` : kit.line}</span>
          </span>
          <span class="kit-menu__key">{kitKey(index, mac)}</span>
        </button>
      ))}
      <button type="button" role="menuitem" class="kit-menu__item kit-menu__home" onClick={onHome}>
        <span class="kit-menu__words">
          <span class="kit-menu__name">{COPY.kitMenu.home}</span>
        </span>
        <span class="kit-menu__key">{mac ? "⌘0" : "Ctrl+0"}</span>
      </button>
    </div>
  );
}
