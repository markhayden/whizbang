// Not connected (D4.07): the page has no key, or a key from an earlier start of whizbang
// play, so nothing on it can work. The whole page says so: one sentence and the way back,
// with no "Try again", since trying again can't fix it. The host's own words sit under
// "Details", as an error's do (D4.03).
import { useState } from "preact/hooks";
import { COPY, PRODUCT_NAME } from "../copy/glossary";

export function NotConnected({ details }: { details?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div class="not-connected">
      <header class="not-connected__bar">
        <span class="not-connected__wordmark">{PRODUCT_NAME}</span>
      </header>
      <main class="not-connected__body" role="alert">
        <h1 class="not-connected__title">{COPY.notConnected.title}</h1>
        <p class="not-connected__said">{COPY.notConnected.said}</p>
        <p class="not-connected__command-row">
          <code class="not-connected__command">{COPY.notConnected.command}</code>
        </p>
        <p class="not-connected__note">
          {COPY.notConnected.note}
          {details ? (
            <>
              {" · "}
              <button type="button" class="not-connected__details" aria-expanded={open} onClick={() => setOpen(!open)}>
                {COPY.notConnected.details}
              </button>
            </>
          ) : null}
        </p>
        {details ? (
          <p class="not-connected__engine" hidden={!open}>
            {details}
          </p>
        ) : null}
      </main>
    </div>
  );
}
