// Lost the connection (D4.04; C1.0, 6): a band under the top bar while the page can't reach
// the host; the page stays as it was, greyed. It retries by itself, says when, and clears
// when the host answers; "Try now" asks at once. Runs already started keep going. The band is
// a polite status, said once as it comes; its countdown is left out of what is said, so a
// reader is not told every second.
import { COPY } from "../copy/glossary";

export function OfflineBand({ seconds, onTry }: { seconds: number | null; onTry: () => void }) {
  return (
    <div class="offline" role="status">
      <span class="offline__dot" />
      <span class="offline__said" aria-live="off">
        {seconds === null ? COPY.offline.trying : COPY.offline.said(seconds)}
      </span>
      <span class="offline__ask">
        {COPY.offline.ask[0]}
        <span class="offline__command">{COPY.offline.ask[1]}</span>
        {COPY.offline.ask[2]}
      </span>
      <button type="button" class="button button--band" onClick={onTry}>
        {COPY.offline.tryNow}
      </button>
    </div>
  );
}
