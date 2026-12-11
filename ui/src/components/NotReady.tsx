// Not ready (D4.06; C1.0, 6): a task or tool needs a model this setup lacks. Said on its form
// before it is filled in, never after Run; the fix is one button away. A model that is coming
// down says how far, and the form can be filled in meanwhile.
import type { ComponentChildren } from "preact";
import { percent } from "../format";

export interface NotReadyProps {
  /** "FORM · labels". */
  place: string;
  title: string;
  said: string;
  /** A download under way: how far, and its words ("2.0 of 3.2 GB · about 1 min left"). */
  progress?: { share: number; said: string };
  actions?: ComponentChildren;
}

export function NotReady({ place, title, said, progress, actions }: NotReadyProps) {
  return (
    <section class="not-ready">
      <div class="not-ready__place">{place}</div>
      <h2 class="not-ready__title">{title}</h2>
      {progress ? (
        <>
          <div class="not-ready__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(progress.share)} aria-label={title}>
            <span class="not-ready__fill" style={{ width: `${percent(progress.share)}%` }} />
          </div>
          <div class="not-ready__progress">{progress.said}</div>
        </>
      ) : null}
      <p class="not-ready__said">{said}</p>
      {actions ? <div class="not-ready__actions">{actions}</div> : null}
    </section>
  );
}
