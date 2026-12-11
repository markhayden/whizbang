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

// What else the two places of a result share (plan mU, task B4b): the series shown on a
// measure's chart, a check's place picked, which the right panel sets and the main column
// draws. One value a run and a name, kept while the page is open.
const shared = new Map<string, unknown>();

export function share(run: string, name: string, value: unknown): void {
  shared.set(`${run}\n${name}`, value);
  for (const listener of [...listeners]) listener();
}

export function useShared<T>(run: string, name: string, initial: T): T {
  const key = `${run}\n${name}`;
  const [value, setValue] = useState<T>((shared.has(key) ? shared.get(key) : initial) as T);
  useEffect(() => {
    const listen = () => setValue((shared.has(key) ? shared.get(key) : initial) as T);
    listen();
    listeners.add(listen);
    return () => void listeners.delete(listen);
  }, [key]);
  return value;
}
