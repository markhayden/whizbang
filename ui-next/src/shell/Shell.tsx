// The skeleton's frame (plan mU, task B1b): the page shows that it reached the host with its
// token, or says why it did not. The shell of the design (the top bar, the panels, the D4
// states) is task B1c's, which replaces this.
import type { ApiError } from "../api/client";

export type Reach = { state: "asking" } | { state: "ready"; version: string } | { state: "refused"; error: ApiError };

export function Shell({ reach }: { reach: Reach }) {
  return (
    <>
      <header class="skeleton__bar">
        <span class="skeleton__wordmark">whizbang</span>
        <span class="skeleton__state" role="status">
          {reach.state === "ready" ? `ready · ${reach.version}` : reach.state === "asking" ? "connecting" : "not connected"}
        </span>
      </header>
      <main>
        {reach.state === "refused" ? (
          <p class="skeleton__refused" role="alert">
            {reach.error.message}
          </p>
        ) : null}
      </main>
    </>
  );
}
