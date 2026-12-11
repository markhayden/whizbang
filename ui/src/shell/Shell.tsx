// The shell every screen sits in (plan mU, task B1c, item 1): the top bar, then the page in
// one column or three, and the D4 states that belong to the page as a whole: lost the
// connection (a band under the top bar, the page greyed and its runs going on) and not
// connected (the whole page). Under 1280 px of window the page keeps its 1280 and scrolls
// sideways. It shows what it is given; src/shell/App.tsx holds the state.
import type { ComponentChildren } from "preact";
import { NotConnected } from "../components/NotConnected";
import { OfflineBand } from "../components/OfflineBand";
import { PanelToggles } from "../components/PanelToggles";
import { StatusBar, type Reach } from "../components/StatusBar";
import { TopBar, type TopLink } from "../components/TopBar";
import { Where, type WhereProps } from "../components/Where";
import type { PageView } from "../pages/route-registry";
import { Columns } from "./Columns";
import type { Meter } from "./money";
import type { Panel, Side } from "./panels";

export interface ShellProps {
  reach: Reach;
  /** The host's own words for a refusal, under Details on Not connected. */
  refusal?: string;
  /** Seconds to the next try while the host can't be reached; null while it is asked. */
  retryIn?: number | null;
  onRetry?: () => void;
  view: PageView | null;
  links: TopLink[];
  menu: TopLink[];
  /** What ⋯ does beside its pages: Quit (task B9b). */
  actions?: Array<{ label: string; onPick: () => void }>;
  meter: Meter | null;
  panels: Record<Side, Panel>;
  onPanels: (side: Side, panel: Panel) => void;
  onSearch?: () => void;
  /** The kit chip's menu: the kits, the current one, where picking one goes. */
  kitMenu?: WhereProps["menu"];
  /** What opens over the page: search. */
  overlay?: ComponentChildren;
  /** Home's status bar, with the host's facts. */
  status?: { store?: string; version?: string; backends?: Array<{ name: string; ready: boolean }> };
}

export function Shell(props: ShellProps) {
  const { reach, view, panels, onPanels } = props;
  if (reach === "refused") return <NotConnected details={props.refusal} />;
  const threeColumns = Boolean(view?.left || view?.right);
  const toggles = threeColumns ? (
    <PanelToggles
      left={Boolean(view?.left) && panels.left.open}
      right={Boolean(view?.right) && panels.right.open}
      onLeft={() => onPanels("left", { ...panels.left, open: !panels.left.open })}
      onRight={() => onPanels("right", { ...panels.right, open: !panels.right.open })}
    />
  ) : null;
  let body: ComponentChildren = null;
  if (view) body = threeColumns ? <Columns left={view.left} main={view.main} right={view.right} panels={panels} onPanels={onPanels} /> : <main class="shell__page">{view.main}</main>;
  return (
    <div class={`shell${reach === "offline" ? " shell--offline" : ""}`}>
      <TopBar
        homeHref="#/"
        where={view?.where ? <Where kit={view.where.kit} task={view.where.task} menu={props.kitMenu} /> : null}
        links={props.links}
        toggles={toggles}
        meter={props.meter}
        meterHref="#/models"
        menu={props.menu}
        actions={props.actions}
        onSearch={props.onSearch}
      />
      {reach === "offline" ? <OfflineBand seconds={props.retryIn ?? null} onTry={() => props.onRetry?.()} /> : null}
      <div class="shell__body" inert={reach === "offline" ? true : undefined}>
        {body}
      </div>
      {props.overlay}
      {props.status ? <StatusBar reach={reach} store={props.status.store} version={props.status.version} backends={props.status.backends} /> : null}
    </div>
  );
}
