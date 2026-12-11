// Where you are, in the top bar (every frame's top bar; the v0.3 board's "Top bar"): the kit
// chip in its kit's tone, which opens the kit switcher, then the task, which opens the task's
// menu. A page with no kit (Home, History) shows neither. Given the kits (`menu`), the chip
// opens the kit menu under it itself: a press outside or Escape shuts it, Escape giving the
// focus back to the chip.
import { useEffect, useRef, useState } from "preact/hooks";
import { KitMenu, type MenuKit } from "./KitMenu";
import type { Tone } from "./kitTone";

export interface WhereProps {
  kit?: { name: string; tone: Tone };
  task?: string;
  onKit?: () => void;
  onTask?: () => void;
  /** The kits the chip's menu lists, the current one, and where picking one goes. */
  menu?: { kits: MenuKit[]; current?: string; mac?: boolean; onPick: (id: string) => void; onHome: () => void };
}

export function Where({ kit, task, onKit, onTask, menu }: WhereProps) {
  const [open, setOpen] = useState(false);
  const chip = useRef<HTMLButtonElement>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const press = (event: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setOpen(false);
    };
    // Escape wherever the focus is, the chip's own included, as the ⋯ menu's.
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      chip.current?.focus();
    };
    document.addEventListener("pointerdown", press);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", press);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const shut = () => {
    setOpen(false);
    chip.current?.focus();
  };
  return (
    <nav class="where">
      {kit ? (
        <span
          class="where__kit-wrap"
          ref={wrap}
          onKeyDown={(event) => {
            // Taken here as well as on the document, so an Escape that comes before the
            // document's listener is set (the menu just opened) still shuts it.
            if (event.key === "Escape" && open) shut();
          }}
        >
          <button
            type="button"
            ref={chip}
            class="where__kit"
            aria-haspopup="menu"
            aria-expanded={menu ? open : undefined}
            onClick={() => {
              onKit?.();
              if (menu) setOpen(!open);
            }}
          >
            <span class={`where__tone tone--${kit.tone}`} />
            <span class="where__kit-name">{kit.name}</span>
            <span class="where__caret">▾</span>
          </button>
          {menu && open ? (
            <span class="where__menu">
              <KitMenu
                kits={menu.kits}
                current={menu.current}
                mac={menu.mac}
                focus
                onPick={(id) => {
                  setOpen(false);
                  menu.onPick(id);
                }}
                onHome={() => {
                  setOpen(false);
                  menu.onHome();
                }}
                onClose={shut}
              />
            </span>
          ) : null}
        </span>
      ) : null}
      {kit && task ? <span class="where__slash">/</span> : null}
      {task ? (
        <button type="button" class="where__task" aria-haspopup="menu" onClick={onTask}>
          {task} ▾
        </button>
      ) : null}
    </nav>
  );
}
