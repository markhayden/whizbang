// The shell's keys (plan mU, task B1c, item 1; the top bar's and the panels' boards): ⌘K
// search, ⌘↵ run, ⌘S save, ⌘0 Home, ⌘1 to ⌘9 a kit, each with Control the same; `[` and `]`
// the left and the right panel, ⌘\ both. Carried from ui/src/keyboard.ts, with the panels'.

export interface Keys {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export type KeyAction =
  | { kind: "search" }
  | { kind: "run" }
  | { kind: "save" }
  | { kind: "home" }
  | { kind: "kit"; index: number }
  | { kind: "panel"; which: "left" | "right" | "both" };

/**
 * What a key does, or null when it is the page's. `editing` says the key went to a field,
 * where `[` and `]` are typed, not panel toggles.
 */
export function actionOf(event: Keys, editing = false): KeyAction | null {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (!(event.metaKey || event.ctrlKey)) {
    if (editing || event.altKey || event.shiftKey) return null;
    if (key === "[") return { kind: "panel", which: "left" };
    if (key === "]") return { kind: "panel", which: "right" };
    return null;
  }
  if (event.altKey || event.shiftKey) return null;
  if (key === "k") return { kind: "search" };
  if (key === "Enter") return { kind: "run" };
  if (key === "s") return { kind: "save" };
  if (key === "\\") return { kind: "panel", which: "both" };
  if (key === "0") return { kind: "home" };
  if (/^[1-9]$/.test(key)) return { kind: "kit", index: Number(key) - 1 };
  return null;
}

/** Whether a key went to something a person types in. */
export function isEditing(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.tagName !== "string") return false;
  return element.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName);
}
