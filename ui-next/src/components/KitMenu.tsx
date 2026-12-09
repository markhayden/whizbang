// The menu the top bar's kit chip opens (the v0.3 board's top bar: "kit ▸ task"): every kit
// with its line and its key (⌘1 to ⌘9 on a Mac, Ctrl+1 to Ctrl+9 elsewhere, as
// src/shell/keys.ts takes them), the current one marked, and Home with ⌘0 at its foot. The
// board draws the chip's caret but not the menu, so it is drawn as the ⋯ menu is. The arrow
// keys move the focus through its items (Home and End to the first and the last), and Escape
// shuts it (`onClose`), whose opener gives the focus back to the chip.
import { useEffect, useRef } from "preact/hooks";
import { COPY } from "../copy/glossary";
import type { Tone } from "./kitTone";
import { onMac } from "./TopBar";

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
  /** Whether the page runs on a Mac, which says ⌘; by the browser's platform when not given. */
  mac?: boolean;
  /** Whether the menu takes the focus when it opens: the current kit's item, else the first. */
  focus?: boolean;
  onPick: (id: string) => void;
  onHome: () => void;
  onClose?: () => void;
}

export function KitMenu({ kits, current, note, mac = onMac(), focus = false, onPick, onHome, onClose }: KitMenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  const items = () => Array.from(menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []);
  useEffect(() => {
    if (!focus) return;
    const all = items();
    (all.find((item) => item.getAttribute("aria-current") === "true") ?? all[0])?.focus();
  }, [focus]);
  const onKey = (event: KeyboardEvent) => {
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = (index: number) => {
      event.preventDefault();
      all[(index + all.length) % all.length]?.focus();
    };
    if (event.key === "ArrowDown") to(at + 1);
    else if (event.key === "ArrowUp") to(at < 0 ? all.length - 1 : at - 1);
    else if (event.key === "Home") to(0);
    else if (event.key === "End") to(all.length - 1);
    else if (event.key === "Escape" && onClose) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };
  return (
    <div class="kit-menu" role="menu" aria-label={COPY.kitMenu.label} ref={menu} onKeyDown={onKey}>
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
