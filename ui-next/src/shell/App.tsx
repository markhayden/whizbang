// The page's state (plan mU, task B1c, item 1): whether the host answers, hello, the books'
// spend meter, the route and the page that takes it, the panels, and the keys. The token is
// taken from the address and kept for this tab (src/shell/token.ts); a request refused 401
// shows Not connected; one the host does not answer shows the lost-connection band and is
// asked again by itself, every 4 s, until it answers. Nothing in the address is acted on but
// the token: a route only chooses a page. Search (⌘K, or the top bar's Search) opens over any
// page once the host has answered, and the kit chip opens the kit menu (task B6).
import { useCallback, useEffect, useMemo, useState } from "preact/hooks";
import { ApiError, type Client } from "../api/client";
import type { Hello } from "../api/types";
import { kitTone } from "../components/kitTone";
import type { Reach } from "../components/StatusBar";
import { Search } from "../pages/search/Search";
import { useQuit } from "../pages/quit/QuitDialog";
import { COPY } from "../copy/glossary";
import { linksOf, pageFor, type PageEntry } from "../pages/route-registry";
import { actionOf, isEditing } from "./keys";
import { meterOf, type Meter, type SpendAnswer } from "./money";
import { recall, remember, startOf, type Panel, type Side } from "./panels";
import { hrefOf, parseRoute } from "./routes";
import { Shell } from "./Shell";

/** Seconds between tries while the host can't be reached (D4.04). */
export const RETRY_SECONDS = 4;

export interface AppProps {
  client: Client;
  pages: readonly PageEntry[];
  /** Set by the client when a call is refused 401. */
  refused: ApiError | null;
  /** A new token a later hash brought: ask again. */
  asked: number;
  storage: Storage | null;
}

export function App({ client, pages, refused, asked, storage }: AppProps) {
  const [reach, setReach] = useState<Reach>("asking");
  const [hello, setHello] = useState<Hello | null>(null);
  const [meter, setMeter] = useState<Meter | null>(null);
  const [retryIn, setRetryIn] = useState<number | null>(null);
  const [tries, setTries] = useState(0);
  const [searching, setSearching] = useState(false);
  const [hash, setHash] = useState(window.location.hash);
  const [panels, setPanels] = useState<Record<Side, Panel>>(() => {
    const kept = recall(storage);
    return { left: startOf("left", window.innerWidth, kept.left), right: startOf("right", window.innerWidth, kept.right) };
  });

  const readSpend = useCallback(() => {
    client.request<SpendAnswer>("GET", "/api/spend").then(
      (answer) => setMeter(meterOf(answer)),
      () => setMeter(null),
    );
  }, [client]);

  // Hello, asked at the start, again for a new token, and again after each lost try.
  useEffect(() => {
    let gone = false;
    setRetryIn(null);
    client.hello().then(
      (answer) => {
        if (gone) return;
        setHello(answer);
        setReach("ready");
        readSpend();
      },
      (error: ApiError) => {
        if (gone) return;
        if (error.status === 401) setReach("refused");
        else {
          setReach("offline");
          setRetryIn(RETRY_SECONDS);
        }
      },
    );
    return () => {
      gone = true;
    };
  }, [client, asked, tries, readSpend]);

  useEffect(() => {
    if (refused) setReach("refused");
  }, [refused]);

  // The countdown of the lost-connection band, then the next try.
  useEffect(() => {
    if (reach !== "offline" || retryIn === null) return;
    const timer = setTimeout(() => {
      if (retryIn <= 1) setTries((n) => n + 1);
      else setRetryIn(retryIn - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [reach, retryIn]);

  useEffect(() => client.onSettled(readSpend), [client, readSpend]);

  useEffect(() => {
    const follow = () => setHash(window.location.hash);
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  const onPanels = useCallback(
    (side: Side, panel: Panel) => {
      setPanels((current) => {
        const next = { ...current, [side]: panel };
        remember(storage, next);
        return next;
      });
    },
    [storage],
  );

  const kits = hello?.kits ?? [];
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const action = actionOf(event, isEditing(event.target));
      if (!action) return;
      if (action.kind === "panel") {
        event.preventDefault();
        setPanels((current) => {
          const open = action.which === "both" ? !(current.left.open || current.right.open) : null;
          const next = {
            left: action.which === "right" ? current.left : { ...current.left, open: open ?? !current.left.open },
            right: action.which === "left" ? current.right : { ...current.right, open: open ?? !current.right.open },
          };
          remember(storage, next);
          return next;
        });
      } else if (action.kind === "search") {
        event.preventDefault();
        setSearching(true);
      } else if (action.kind === "home") {
        event.preventDefault();
        window.location.hash = hrefOf({ name: "home" });
      } else if (action.kind === "kit") {
        const kit = kits[action.index];
        if (!kit) return;
        event.preventDefault();
        window.location.hash = hrefOf({ name: "kit", kit: kit.id });
      }
      // ⌘↵ and ⌘S belong to the pages that have a run and a draft.
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [kits, storage]);

  const quit = useQuit(client, hello);
  const route = useMemo(() => parseRoute(hash), [hash]);
  const page = pageFor(pages, route);
  const view = page && reach !== "asking" ? page.view({ route, client, hello }) : null;
  const current = (links: Array<{ label: string; href: string }>) => links.map((link) => ({ ...link, current: link.href === hrefOf(route) }));
  const go = (to: string) => {
    window.location.hash = to;
  };
  const kitMenu = {
    kits: kits.map((kit, index) => ({ id: kit.id, name: kit.name ?? kit.id, line: kit.line ?? "", tone: kitTone(index) })),
    current: route.name === "kit" ? route.kit : undefined,
    onPick: (id: string) => go(hrefOf({ name: "kit", kit: id })),
    onHome: () => go(hrefOf({ name: "home" })),
  };
  const backends = (hello?.backends ?? []).map((backend) => ({ name: backend.name, ready: Boolean(backend.ready) }));
  if (quit.stopped) return quit.stopped;
  return (
    <Shell
      reach={reach}
      refusal={refused?.message}
      retryIn={retryIn}
      onRetry={() => setTries((n) => n + 1)}
      view={view}
      links={current(linksOf(pages, "bar"))}
      menu={linksOf(pages, "menu")}
      actions={reach === "ready" ? [{ label: COPY.quit.menu, onPick: quit.ask }] : []}
      meter={meter}
      panels={panels}
      onPanels={onPanels}
      onSearch={() => setSearching(true)}
      kitMenu={kitMenu}
      overlay={quit.dialog ?? (searching && reach === "ready" ? <Search hello={hello} client={client} go={go} onClose={() => setSearching(false)} /> : null)}
      status={route.name === "home" || route.name === "models" || route.name === "history" ? { store: hello?.store, version: hello?.version, backends } : undefined}
    />
  );
}
