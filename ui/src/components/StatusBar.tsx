// The status bar at the foot of Home (frame D3.1): whether the host answers, the store, each
// backend's readiness, and the version. It is the page's one status, which a reader that
// does not see the page is told of as it changes. A backend that is not ready says why after
// its dot, in the host's words ("no key"), or "not ready" when the host gives none, so the
// dot's colour is never the only sign.
import { COPY } from "../copy/glossary";

export type Reach = "asking" | "ready" | "offline" | "refused";

export interface StatusBarProps {
  reach: Reach;
  store?: string;
  backends?: Array<{ name: string; ready: boolean; why?: string }>;
  version?: string;
}

export function StatusBar({ reach, store, backends = [], version }: StatusBarProps) {
  const dot = (ready: boolean) => <span class={ready ? "status-bar__dot status-bar__dot--ready" : "status-bar__dot"}>●</span>;
  return (
    <footer class="status-bar">
      <span class="status-bar__left" role="status">
        {dot(reach === "ready")} {COPY.reach[reach]}
        {store ? ` · ${COPY.reach.store(store)}` : ""}
        {backends.map((backend) => (
          <span key={backend.name}>
            {" · "}
            {backend.name} {dot(backend.ready)}
            {backend.ready ? null : <span class="status-bar__why"> {backend.why || COPY.reach.notReady}</span>}
          </span>
        ))}
      </span>
      {version ? <span class="status-bar__version">{COPY.reach.version(version)}</span> : null}
    </footer>
  );
}
