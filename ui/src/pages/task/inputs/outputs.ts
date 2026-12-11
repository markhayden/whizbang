// The earlier runs' outputs a form's binding pickers offer, read fresh (O1-52; plan mU, task
// B2b): when the form opens, again on the first look at the runs going and whenever one of
// them ends, when a run the page followed settles, and when the window comes back. An answer
// of an older read than the newest is dropped, and so is a later page asked before the list
// was read again. Carried from ui/src/screens/workspace/Workspace.tsx's `useBindings`.
import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError, type Client } from "../../../api/client";
import { listOutputs, type ListedRun } from "../../../api/data";

export interface Outputs {
  runs: ListedRun[];
  more: boolean;
  failed: string | null;
}

/** How often the runs going are looked at, in milliseconds. */
export const LOOK_MS = 2000;

const said = (error: unknown) => (error instanceof ApiError ? error.message : String(error));

export function useOutputs(client: Client, types: string[]): { outputs: Record<string, Outputs>; more: (type: string) => void } {
  const [outputs, setOutputs] = useState<Record<string, Outputs>>({});
  const read = useRef(0);
  const key = types.join(",");
  const readAll = () => {
    const mine = (read.current += 1);
    for (const type of types) {
      listOutputs(client, type).then(
        (page) => {
          if (read.current === mine) setOutputs((now) => ({ ...now, [type]: { runs: page.runs, more: page.more, failed: null } }));
        },
        (error: unknown) => {
          if (read.current === mine) setOutputs((now) => ({ ...now, [type]: { runs: [], more: false, failed: said(error) } }));
        },
      );
    }
  };
  const again = useRef(readAll);
  again.current = readAll;
  useEffect(() => {
    if (types.length === 0) return;
    let stopped = false;
    let going: Set<string> | null = null;
    again.current();
    const look = () =>
      client.openRuns().then(
        (runs) => {
          if (stopped) return;
          const now = new Set(runs.map((run) => run.run));
          // The first look reads again: a run may have ended between the first read and it.
          if (going === null || [...going].some((run) => !now.has(run))) again.current();
          going = now;
        },
        () => undefined,
      );
    void look();
    const timer = setInterval(() => void look(), LOOK_MS);
    const off = client.onSettled(() => again.current());
    const back = () => again.current();
    window.addEventListener("focus", back);
    return () => {
      stopped = true;
      clearInterval(timer);
      off();
      window.removeEventListener("focus", back);
    };
  }, [client, key]);
  const more = (type: string) => {
    const mine = read.current;
    const last = outputs[type]?.runs.at(-1)?.run;
    if (!last) return;
    listOutputs(client, type, last).then(
      (page) => {
        if (read.current !== mine) return;
        setOutputs((now) => {
          const was = now[type]?.runs ?? [];
          return { ...now, [type]: { runs: [...was, ...page.runs.filter((one) => !was.some((seen) => seen.run === one.run))], more: page.more, failed: null } };
        });
      },
      () => undefined,
    );
  };
  return { outputs, more };
}
