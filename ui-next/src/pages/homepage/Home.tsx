// Home (frame D3.1; O1-01, 13, 84; P-D): where a person starts, by choosing a kit. The intro
// with the emblem and the crew, Continue (the runs going and the drafts not yet run), each kit's
// panel with its first tasks and the way into the kit's page, the tools, and the store's
// pictures, whatever door gave each. A picture picked here or in search (`#/?picture=<id>`)
// opens its card with every task that takes a picture; picking one opens that task's draft
// with the picture given, and replaces a draft not yet run only once the person says so.
// Carried in meaning from ui/src/screens/homepage/Home.tsx.
import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError, type Client } from "../../api/client";
import { draftOf, localStore, readDrafts, saveDraft, type Draft } from "../../api/drafts";
import { asPicture, fetchCard, LIBRARY_PAGE, listLibrary, momentWords, shownName, SHOWS, tileLine, type LibraryCard, type LibraryPicture, type Show } from "../../api/library";
import { tasksOf, type Hello, type OpenRun, type Picture, type Task } from "../../api/types";
import { Badge } from "../../components/Badge";
import { BrandArt } from "../../components/BrandArt";
import { kitTone } from "../../components/kitTone";
import { ListPanel } from "../../components/ListPanel";
import { Wordmark } from "../../components/Wordmark";
import { COPY } from "../../copy/glossary";
import { ago, bytes, middle } from "../../format";
import { hrefOf } from "../../shell/routes";
import { draftWith, startersOf, type Starter } from "./picked";
import { StoredPicture } from "./StoredPicture";

export interface HomeProps {
  hello: Hello | null;
  client: Client;
  /** A picture picked here or in search, to start a task with. */
  picture?: string;
  go?: (hash: string) => void;
}

/** How often Home asks again for the runs still going. */
export const OPEN_EVERY_MS = 2000;
/** How many tasks a kit's panel shows before it names the rest. */
export const SHOWN_TASKS = 4;

const goTo = (hash: string) => {
  window.location.hash = hash;
};

export function Home({ hello, client, picture, go = goTo }: HomeProps) {
  const kits = Array.isArray(hello?.kits) ? hello.kits : [];
  const tasks = tasksOf(hello);
  const tools = tasks.filter((task) => task.kind === "primitive");
  const [asked, setAsked] = useState(0);
  const library = useLibrary(client, asked);
  const kitName = (id: string | null | undefined) => kits.find((kit) => kit.id === id)?.name ?? id ?? "";
  return (
    <div class="home">
      <section class="home__intro">
        <div class="home__lead">
          <div class="home__brand">
            <BrandArt kind="emblem" src="brand/emblem.webp" alt="" />
            <div class="home__words">
              <h1 class="home__title">
                <Wordmark size="home" />
                <span class="home__page">{` · ${COPY.home.title}`}</span>
              </h1>
              <p class="home__line">{COPY.home.line}</p>
              <p class="home__promise">{COPY.home.promise}</p>
            </div>
          </div>
          <ol class="home__steps">
            {COPY.home.steps.map((step) => (
              <li class="home__step" key={step.n}>
                <span class="home__step-n">{step.n}</span>
                <span class="home__step-title">{step.title}</span>
                <span class="home__step-line">{step.line}</span>
              </li>
            ))}
          </ol>
        </div>
        <BrandArt kind="crew" src="brand/crew.webp" alt={COPY.home.crew} />
      </section>

      <Continue client={client} tasks={tasks} kitName={kitName} go={go} />

      <div class="home__kits">
        {kits.length === 0 ? <p class="home__none">{COPY.home.noKits}</p> : null}
        {kits.map((kit, index) => {
          const all = Array.isArray(kit.tasks) ? kit.tasks : [];
          const rest = all.slice(SHOWN_TASKS);
          const name = kit.name ?? kit.id;
          const kitHref = hrefOf({ name: "kit", kit: kit.id });
          return (
            <ListPanel
              key={kit.id}
              title={name}
              line={kit.line ?? ""}
              count={COPY.panel.tasks(all.length)}
              tone={kitTone(index)}
              rows={all.slice(0, SHOWN_TASKS).map((task) => ({
                label: task.uses ? `${task.title ?? task.name} · ${COPY.home.uses(kitName(task.uses))}` : (task.title ?? task.name),
                aside: task.shape ?? "",
                href: hrefOf({ name: "kit", kit: kit.id, task: task.name }),
              }))}
              more={{ label: rest.length ? COPY.home.more(rest.length, rest.map((task) => (task.title ?? task.name).toLowerCase()).join(", ")) : COPY.home.openKit(name), href: kitHref }}
            />
          );
        })}
        {tools.length ? (
          <ListPanel
            title={COPY.panel.toolsTitle}
            line={COPY.panel.singleSteps}
            count={COPY.panel.tools(tools.length)}
            rows={tools.slice(0, SHOWN_TASKS).map((tool) => ({ label: tool.name, aside: tool.kit ? kitName(tool.kit) : "", href: hrefOf({ name: "record", record: tool.name }) }))}
          />
        ) : null}
      </div>

      <Library
        client={client}
        library={library}
        picture={picture}
        hello={hello}
        go={go}
        onImported={() => setAsked((n) => n + 1)}
      />
    </div>
  );
}

/** Continue: each run going, then each draft not yet run, newest first; or that there is none. */
function Continue({ client, tasks, kitName, go }: { client: Client; tasks: Task[]; kitName: (id: string | null | undefined) => string; go: (hash: string) => void }) {
  const [open, setOpen] = useState<OpenRun[]>([]);
  const [drafts] = useState<Draft[]>(() => readDrafts(localStore()));
  useEffect(() => {
    let live = true;
    const look = () =>
      client.openRuns().then(
        (runs) => live && setOpen(runs),
        () => undefined,
      );
    void look();
    const timer = setInterval(() => void look(), OPEN_EVERY_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [client]);
  const now = Date.now();
  const taskOf = (name: string) => tasks.find((task) => task.name === name);
  return (
    <section class="home__panel home__continue" aria-labelledby="home-continue">
      <h2 class="home__panel-title" id="home-continue">
        {COPY.home.continue}
      </h2>
      {open.length === 0 && drafts.length === 0 ? <p class="home__none">{COPY.home.nothingGoing}</p> : null}
      {open.map((run) => {
        const task = taskOf(run.action);
        return (
          <button type="button" class="continue-row" key={run.run} onClick={() => go(hrefOf({ name: "run", id: run.run }))}>
            <span class="continue-row__thumb" />
            <span class="continue-row__title">{task?.title ?? run.action}</span>
            <span class="continue-row__what">{`${kitName(task?.kit)} · ${run.run}`}</span>
            <Badge kind="running" detail={run.state === "stopping" ? COPY.home.stopping : undefined} />
            <span class="continue-row__when">{ago(run.started_ms, now)}</span>
          </button>
        );
      })}
      {drafts.map((draft) => {
        const task = taskOf(draft.task);
        const first = Object.keys(draft.pictures)[0];
        const named = first ? draft.pictures[first]?.name : undefined;
        return (
          <button type="button" class="continue-row" key={`draft-${draft.task}`} onClick={() => go(hrefOf({ name: "kit", kit: draft.kit, task: draft.task }))}>
            {first ? <StoredPicture client={client} id={first} class="continue-row__thumb" /> : <span class="continue-row__thumb" />}
            <span class="continue-row__title">{task?.title ?? draft.task}</span>
            <span class="continue-row__what">{named ? `${draft.kit} · ${named}` : draft.kit}</span>
            <Badge kind="draft" />
            <span class="continue-row__when">{ago(draft.at, now)}</span>
          </button>
        );
      })}
    </section>
  );
}

type Library = ReturnType<typeof useLibrary>;

/** The library's pictures under one chip, a page at a time, and how many each chip holds. */
export function useLibrary(client: Client, asked: unknown) {
  const [show, setShow] = useState<Show>("all");
  // Each answer is kept with the chip it was asked for, and one for another chip than the
  // one shown now is dropped: a slow answer never fills the wrong chip.
  const [listed, setListed] = useState<{ show: Show; pictures: LibraryPicture[]; more: boolean; loaded: boolean }>({ show: "all", pictures: [], more: false, loaded: false });
  const [failed, setFailed] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<Show, number>>({ all: 0, named: 0, inputs: 0, imported: 0 });
  const said = (error: unknown) => (error instanceof ApiError ? error.message : String(error));
  useEffect(() => {
    let live = true;
    const tab = show;
    setListed((now) => (now.show === tab ? now : { show: tab, pictures: [], more: false, loaded: false }));
    listLibrary(client, tab).then(
      (page) => {
        if (!live) return;
        setFailed(null);
        setListed({ show: tab, pictures: page.pictures, more: page.more, loaded: true });
        setCounts(page.counts);
      },
      // A refused token is the shell's to say, once.
      (error: unknown) => live && !(error instanceof ApiError && error.status === 401) && setFailed(said(error)),
    );
    return () => {
      live = false;
    };
  }, [client, asked, show]);
  const current = listed.show === show ? listed : { show, pictures: [], more: false, loaded: false };
  const next = () => {
    const tab = show;
    const last = current.pictures[current.pictures.length - 1];
    if (!last) return;
    listLibrary(client, tab, last.id, LIBRARY_PAGE).then(
      (page) => {
        setListed((now) => (now.show !== tab ? now : { ...now, pictures: [...now.pictures, ...page.pictures.filter((one) => !now.pictures.some((seen) => seen.id === one.id))], more: page.more }));
        setCounts(page.counts);
      },
      (error: unknown) => setFailed(said(error)),
    );
  };
  return { show, choose: setShow, pictures: current.pictures, more: current.more, loaded: current.loaded, failed, counts, next };
}

function Library({ client, library, picture, hello, go, onImported }: { client: Client; library: Library; picture?: string; hello: Hello | null; go: (hash: string) => void; onImported: () => void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const upload = (files: File[]) => {
    setProblem(null);
    void Promise.all(
      files.map((file) =>
        client.uploadPicture(file).catch((error: unknown) => {
          setProblem(error instanceof ApiError ? error.message : String(error));
        }),
      ),
    ).then(onImported);
  };
  return (
    <section class="home__panel home__library" aria-labelledby="home-pictures">
      <header class="home__library-head">
        <span class="home__library-left">
          <h2 class="home__panel-title" id="home-pictures">{`${COPY.library.title} · ${COPY.library.inStore(library.counts.all)}`}</h2>
          <span class="home__chips" role="tablist" aria-label={COPY.library.which}>
            {SHOWS.map((show) => (
              <button
                type="button"
                role="tab"
                key={show.value}
                aria-selected={library.show === show.value ? "true" : "false"}
                class={`home__chip${library.show === show.value ? " home__chip--on" : ""}`}
                onClick={() => library.choose(show.value)}
              >
                {show.label} <span class="home__chip-count">{library.counts[show.value]}</span>
              </button>
            ))}
          </span>
        </span>
        <label class="home__import">
          {COPY.library.import}
          <input
            class="visually-hidden"
            type="file"
            accept="image/*"
            multiple
            onChange={(event) => {
              const input = event.currentTarget as HTMLInputElement;
              upload(Array.from(input.files ?? []));
              input.value = "";
            }}
          />
        </label>
      </header>
      {picture ? (
        <Picked client={client} id={picture} listed={library.pictures.find((one) => one.id === picture)} starters={startersOf(hello)} onClose={() => go(hrefOf({ name: "home" }))} go={go} />
      ) : null}
      {problem ? (
        <p class="home__problem" role="alert">
          {problem}
        </p>
      ) : null}
      {library.failed ? (
        <p class="home__problem" role="alert">
          {COPY.library.failed(library.failed)}
        </p>
      ) : library.loaded && library.pictures.length === 0 ? (
        <p class="home__none">{COPY.library.empty}</p>
      ) : null}
      <div class="home__pictures">
        {library.pictures.map((one) => (
          <figure class="home__tile" data-picture={one.id} key={one.id}>
            <button
              type="button"
              class={`home__pick${one.id === picture ? " home__pick--picked" : ""}`}
              aria-pressed={one.id === picture ? "true" : "false"}
              aria-label={shownName(one)}
              onClick={() => go(hrefOf(one.id === picture ? { name: "home" } : { name: "home", picture: one.id }))}
            >
              <StoredPicture client={client} id={one.id} class="home__thumb" />
            </button>
            <figcaption class="home__tile-words">
              <span class={`home__tile-name${one.name ? "" : " home__tile-name--id"}`}>{shownName(one)}</span>
              <span class="home__tile-line">{tileLine(one)}</span>
            </figcaption>
          </figure>
        ))}
        {library.more ? (
          <button type="button" class="home__more" onClick={library.next}>
            <span>{COPY.library.more}</span>
            <span class="home__more-line">{COPY.library.shown(library.pictures.length, library.counts[library.show])}</span>
          </button>
        ) : null}
      </div>
    </section>
  );
}

/** A picked picture as the page knows it: still being looked up, its card, or not in the store. */
type Found = { state: "looking" } | { state: "kept"; card: LibraryCard } | { state: "none" } | { state: "failed"; why: string };

/** The card of a picked identity: what the library knows of it, with the runs that took it. */
function useFound(client: Client, id: string, listed: LibraryPicture | undefined): Found {
  const [found, setFound] = useState<Found>({ state: "looking" });
  useEffect(() => {
    let live = true;
    setFound(listed ? { state: "kept", card: { ...listed, runs_list: [] } } : { state: "looking" });
    fetchCard(client, id).then(
      (card) => live && setFound({ state: "kept", card }),
      (error: unknown) => live && setFound(error instanceof ApiError && error.status === 404 ? { state: "none" } : { state: "failed", why: error instanceof ApiError ? error.message : String(error) }),
    );
    return () => {
      live = false;
    };
  }, [client, id]);
  return found;
}

/**
 * A picture picked from the library or from search: shown larger, with every task that
 * takes a picture. A picture the store does not hold is said to be missing, and no task is
 * offered.
 */
function Picked(props: { client: Client; id: string; listed: LibraryPicture | undefined; starters: Starter[]; onClose: () => void; go: (hash: string) => void }) {
  const [replacing, setReplacing] = useState<Starter | null>(null);
  const found = useFound(props.client, props.id, props.listed);
  const panel = useRef<HTMLDivElement>(null);
  // Brought into view once for each picture picked, not again on every render (Home
  // renders again as it asks for the runs going).
  useEffect(() => {
    panel.current?.scrollIntoView?.({ block: "nearest" });
  }, [props.id]);
  const card = found.state === "kept" ? found.card : null;
  const picture: Picture | null = card ? asPicture(card) : null;
  const start = (starter: Starter, sure = false) => {
    if (!picture) return;
    const store = localStore();
    if (!sure && draftOf(store, starter.task.name)) {
      setReplacing(starter);
      return;
    }
    saveDraft(store, draftWith(starter, picture, Date.now()));
    props.go(hrefOf({ name: "kit", kit: starter.kit, task: starter.task.name }));
  };
  const close = (
    <button type="button" class="picked__close" onClick={props.onClose}>
      {COPY.picked.close}
    </button>
  );
  if (!picture || !card) {
    return (
      <div class="picked" ref={panel} role="region" aria-label={COPY.picked.unknown}>
        <div class="picked__tasks">
          {found.state === "looking" ? <p class="home__none">{COPY.picked.looking}</p> : null}
          {found.state === "none" ? (
            <p class="home__problem" role="alert">
              {COPY.picked.missing}
            </p>
          ) : null}
          {found.state === "failed" ? (
            <p class="home__problem" role="alert">
              {found.why}
            </p>
          ) : null}
          {close}
        </div>
      </div>
    );
  }
  const size = card.width && card.height ? `${card.width} × ${card.height}` : null;
  const facts = [card.name ? null : COPY.picked.noName, size, typeof card.bytes === "number" ? bytes(card.bytes) : null].filter(Boolean).join(" · ");
  return (
    <div class="picked" ref={panel} role="region" aria-label={COPY.picked.region(picture.name)}>
      <div class="picked__picture">
        <StoredPicture client={props.client} id={props.id} class="picked__thumb" />
        <span class="picked__name">{card.name ? card.name : middle(props.id, 24)}</span>
        {facts ? <span class="picked__fact">{facts}</span> : null}
        {card.first_ms ? <span class="picked__fact">{COPY.picked.first(momentWords(card.first_ms))}</span> : null}
        {card.imported && card.runs === 0 ? <span class="picked__fact">{COPY.picked.notRun}</span> : null}
        {card.runs_list.length > 0 ? (
          <div class="picked__runs" role="group" aria-label={COPY.picked.runsLabel}>
            <span class="picked__runs-title">{COPY.picked.runs(card.runs)}</span>
            {card.runs_list.map((run) => (
              <a key={run.run} class="picked__run" href={hrefOf({ name: "run", id: run.run })}>
                <span class="picked__run-id">{middle(run.run, 16)}</span>
                <span class="picked__run-task">{run.title ?? run.action}</span>
                <span class="picked__run-outcome">{run.outcome}</span>
              </a>
            ))}
          </div>
        ) : null}
      </div>
      <div class="picked__tasks">
        <p class="picked__line">{COPY.picked.start}</p>
        {props.starters.length === 0 ? <p class="home__none">{COPY.picked.none}</p> : null}
        <ul class="picked__list">
          {props.starters.map((starter) => (
            <li key={`${starter.kit}/${starter.task.name}`}>
              <button type="button" class="picked__task" onClick={() => start(starter)}>
                <span class="picked__title">{starter.task.title ?? starter.task.name}</span>
                <span class="picked__as">{COPY.picked.as(starter.kitName, starter.label)}</span>
              </button>
            </li>
          ))}
        </ul>
        {replacing ? (
          <div class="picked__replacing" role="alert">
            <p class="picked__line">{COPY.picked.replacing(replacing.task.title ?? replacing.task.name)}</p>
            <button type="button" class="picked__button picked__button--main" onClick={() => start(replacing, true)}>
              {COPY.picked.replace}
            </button>
            <button type="button" class="picked__button" onClick={() => props.go(hrefOf({ name: "kit", kit: replacing.kit, task: replacing.task.name }))}>
              {COPY.picked.openDraft}
            </button>
          </div>
        ) : null}
        {close}
      </div>
    </div>
  );
}
