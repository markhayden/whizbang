// Loading (D4.02; C1.0, 6): grey shapes where the rows will be, the same size, so nothing
// jumps. Under 300 ms nothing shows at all; past 3 s it says what it is doing. A run's
// progress is never this: it has its own running view.
import { useEffect, useState } from "preact/hooks";

/** The widths of each row's two lines, as the frame draws three rows. */
const ROWS: Array<[number, number]> = [
  [150, 200],
  [120, 230],
  [160, 180],
];

export interface LoadingRowsProps {
  /** What it is doing, said past 3 s: "Reading the store · 276 runs". */
  doing?: string;
  /** Wait before showing anything, and before saying what it does (ms). */
  after?: { shapes: number; words: number };
  /** Show at once, words and all: the gallery's state. */
  now?: boolean;
}

export function LoadingRows({ doing, after = { shapes: 300, words: 3000 }, now = false }: LoadingRowsProps) {
  const [stage, setStage] = useState(now ? 2 : 0);
  useEffect(() => {
    if (now) return;
    const shapes = setTimeout(() => setStage((s) => Math.max(s, 1)), after.shapes);
    const words = setTimeout(() => setStage(2), after.words);
    return () => {
      clearTimeout(shapes);
      clearTimeout(words);
    };
  }, [now, after.shapes, after.words]);
  if (stage === 0) return <div class="loading loading--quiet" aria-busy="true" />;
  return (
    <div class="loading" aria-busy="true">
      {ROWS.map(([first, second], index) => (
        <div class="loading__row" key={index}>
          <span class="loading__thumb" />
          <span class="loading__line" style={{ width: `${first}px` }} />
          <span class="loading__line loading__line--soft" style={{ width: `${second}px` }} />
          <span class="loading__tag" />
        </div>
      ))}
      {stage === 2 && doing ? (
        <p class="loading__doing" aria-live="polite">
          {doing}
        </p>
      ) : null}
    </div>
  );
}
