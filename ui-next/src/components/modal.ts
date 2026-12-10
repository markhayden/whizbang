// What a modal dialog does with the keys and the focus (plan mU, task B8; the review of pull
// request 352, finding F5): it takes the focus when it opens, keeps Tab and Shift+Tab inside
// it, makes everything beside it inert, shuts on Escape, and gives the focus back to what
// opened it when it shuts.
import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

/** The elements inside that take the focus, in order. */
export function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
}

/**
 * Makes inert every element beside the path from `root` up to the body, and gives back a
 * function that undoes it: what was inert already stays so.
 */
export function inertBeside(root: HTMLElement): () => void {
  const made: HTMLElement[] = [];
  for (let at: HTMLElement | null = root; at && at !== document.body; at = at.parentElement) {
    for (const sibling of Array.from(at.parentElement?.children ?? [])) {
      if (sibling === at || !(sibling instanceof HTMLElement) || sibling.hasAttribute("inert")) continue;
      sibling.setAttribute("inert", "");
      made.push(sibling);
    }
  }
  return () => {
    for (const one of made) one.removeAttribute("inert");
  };
}

/**
 * Holds the focus in `ref` while `active`: the element `first` picks (else the first that takes
 * the focus, else the dialog itself) is focused on opening; Escape calls `onClose`.
 */
export function useModal(ref: RefObject<HTMLElement>, onClose: (() => void) | undefined, active: boolean, first?: string): void {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const root = ref.current;
    if (!active || !root) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const undo = inertBeside(root);
    const picked = first ? root.querySelector<HTMLElement>(first) : null;
    const start = (picked && !(picked as HTMLButtonElement).disabled ? picked : null) ?? focusables(root)[0] ?? root;
    start.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close.current?.();
        return;
      }
      if (event.key !== "Tab") return;
      const all = focusables(root);
      if (all.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }
      const at = all.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && at <= 0) {
        event.preventDefault();
        all[all.length - 1]!.focus();
      } else if (!event.shiftKey && (at === -1 || at === all.length - 1)) {
        event.preventDefault();
        all[0]!.focus();
      }
    };
    root.addEventListener("keydown", onKey);
    return () => {
      root.removeEventListener("keydown", onKey);
      undo();
      if (opener && opener.isConnected) opener.focus();
    };
  }, [active, ref, first]);
}
