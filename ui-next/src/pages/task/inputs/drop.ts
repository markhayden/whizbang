// Where files are dropped (plan mU, task B2b): a drag over the place lights it, and the files
// of a drop are handed on. Listened to by name, as the browser names the events (drag over,
// leave, drop), as components/DropZone.tsx listens.
import type { RefObject } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";

/** Whether files are dragged over the place, and the place to listen on. */
export function useDrop<T extends HTMLElement>(onFiles: ((files: File[]) => void) | undefined): { ref: RefObject<T>; over: boolean } {
  const ref = useRef<T>(null);
  const [over, setOver] = useState(false);
  const take = useRef(onFiles);
  take.current = onFiles;
  const on = onFiles !== undefined;
  // Listened to as soon as the place is drawn, so a drop that comes at once is not missed.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !on) return;
    const dragOver = (event: Event) => {
      event.preventDefault();
      setOver(true);
    };
    const leave = () => setOver(false);
    const drop = (event: Event) => {
      event.preventDefault();
      setOver(false);
      take.current?.(Array.from((event as DragEvent).dataTransfer?.files ?? []));
    };
    element.addEventListener("dragover", dragOver);
    element.addEventListener("dragleave", leave);
    element.addEventListener("drop", drop);
    return () => {
      element.removeEventListener("dragover", dragOver);
      element.removeEventListener("dragleave", leave);
      element.removeEventListener("drop", drop);
    };
  }, [on]);
  return { ref, over };
}
