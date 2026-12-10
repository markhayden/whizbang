// Which found thing a result shows, shared by the right panel's list, where a row is picked,
// and the viewer in the main column, which shows it (plan mU, task B4a; frames D1.4, D1.4b:
// "the list is the legend"). One value a run, kept while the page is open.
import { useEffect, useState } from "preact/hooks";

const chosen = new Map<string, number | null>();
const listeners = new Set<() => void>();

export function pick(run: string, index: number | null): void {
  chosen.set(run, index);
  for (const listener of [...listeners]) listener();
}

/** The found thing picked on this run's page, or null for all of them. */
export function usePicked(run: string): number | null {
  const [value, setValue] = useState<number | null>(chosen.get(run) ?? null);
  useEffect(() => {
    const listen = () => setValue(chosen.get(run) ?? null);
    listen();
    listeners.add(listen);
    return () => void listeners.delete(listen);
  }, [run]);
  return value;
}
