// History (plan mU, task B7; frame D3.3; carried in meaning from ui/src/screens/history): every
// run the store keeps, newest first, by pages, named by its task and what was asked, with its
// outcome, time, cost and when; narrowed by kit, result and words, and to one task's earlier
// runs (`?task=<action>`), the filter kept in the address. A row opens its run; hovered it
// offers Copy command, and ⋯ its report. Replays are left out unless asked (`?replayed=`). Make
// a chain picks runs in the order they ran, the host checking each pick and naming its links,
// and Bundle chain saves them as one file (plan mU, task P1; carried from the old History).
// Under the list, the figures `runs stats` gives for the same filter. Every word a run carries
// is put in as text.
import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError, type Client } from "../../api/client";
import { tasksOf, type Hello } from "../../api/types";
import { resultBadge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { kitTone, type Tone } from "../../components/kitTone";
import { RunRow } from "../../components/RunRow";
import { COPY } from "../../copy/glossary";
import { ago } from "../../format";
import { amount } from "../../shell/money";
import { hrefOf } from "../../shell/routes";
import { bundleChain, chainFileName, checkChain, linksOf, pickInChain, sizeWords, type BundleSummary } from "../bundles/bundling";
import { useStored } from "../homepage/StoredPicture";
import { figuresOf, listRuns, REPLAYED, RESULTS, save, withFilter, type Figures, type HistoryRun } from "./calls";
import { CommandShown, useCopyCommand } from "./command";

export interface HistoryProps {
  hello: Hello | null;
  client: Client;
  query: URLSearchParams;
  go?: (hash: string) => void;
  /** The time now; a test passes its own. */
  now?: () => number;
}

/** How long the words wait for the typing to stop before they filter. */
export const WORDS_WAIT_MS = 300;

const goTo = (hash: string) => {
  window.location.hash = hash;
};

/** What was asked, as one line: its words, then its pictures' names. */
export function askedOf(run: Pick<HistoryRun, "words" | "pictures">): string {
  return [...(run.words ?? []), ...(run.pictures ?? [])].join(" · ");
}

/** The picture a row shows: the first it made, else the first it was given. */
export function pictureOf(run: Pick<HistoryRun, "outputs" | "thumb">): string | null {
  return run.outputs?.find((one) => one.type === "image")?.id ?? run.thumb ?? null;
}

/** A row's Pick, while a chain is being made: its place in the chain once picked. */
function Pick({ run, at, onPick }: { run: string; at: number; onPick: () => void }) {
  return (
    <button type="button" class={`history__pick${at >= 0 ? " history__pick--on" : ""}`} aria-label={COPY.historyPage.chain.pickLabel(run)} aria-pressed={at >= 0} onClick={onPick}>
      {at >= 0 ? COPY.historyPage.chain.picked(at + 1) : COPY.historyPage.chain.pick}
    </button>
  );
}

/** The chain being made: how many picked and the links the host found, or why it refuses them; and Bundle chain. */
function Chaining({ picked, checked, saving, problem, onBundle }: { picked: number; checked: BundleSummary | null; saving: boolean; problem: string | null; onBundle: () => void }) {
  const links = checked ? linksOf(checked) : [];
  const words = COPY.historyPage.chain;
  return (
    <section class={`history__chain${problem ? " history__chain--refused" : ""}`} aria-label={words.label}>
      <div class="history__chain-words">
        <p class="history__chain-title">{words.title(picked, links.length)}</p>
        {links.map((link) => (
          <p key={link} class="history__chain-link">
            {COPY.bundles.shown.link(link)}
          </p>
        ))}
        {problem ? (
          <p class="history__chain-link history__chain-link--refused" role="alert">
            {problem}
          </p>
        ) : (
          <p class="history__chain-said">{picked > 0 && !checked ? words.checking : words.said}</p>
        )}
      </div>
      <Button kind="main" disabled={!checked || saving} onClick={onBundle}>
        {words.bundle}
      </Button>
    </section>
  );
}

function Row(props: { client: Client; run: HistoryRun; tone?: Tone; now: number; copying: boolean; onCopy: () => void }) {
  const { run } = props;
  const picture = useStored(props.client, pictureOf(run), 96);
  const [menu, setMenu] = useState(false);
  return (
    <div class="history__item">
      <RunRow
        picture={picture}
        task={run.title ?? run.action}
        tone={props.tone}
        asked={askedOf(run) || "—"}
        outcome={resultBadge(run.result)}
        ms={typeof run.time_ms === "number" ? run.time_ms : undefined}
        cost={typeof run.cost === "number" ? run.cost : 0}
        when={typeof run.at_ms === "number" ? ago(run.at_ms, props.now) : ""}
        href={hrefOf({ name: "run", id: run.run })}
        selected={props.copying || menu}
        onCopy={props.onCopy}
        onMore={() => setMenu(!menu)}
      />
      {menu ? (
        <div class="history__menu" role="menu" aria-label={COPY.historyPage.menu(run.run)}>
          <a class="history__menu-item" role="menuitem" href={hrefOf({ name: "report", id: run.run })}>
            {COPY.historyPage.report}
          </a>
        </div>
      ) : null}
    </div>
  );
}

/** The figures of these runs, in a line under the list. */
function Foot({ shown, figures }: { shown: number; figures: Figures | null }) {
  const ended = figures?.ended;
  const errors = (ended?.error ?? 0) + (ended?.invalid ?? 0);
  return (
    <footer class="history__foot">
      <span>{figures ? COPY.historyPage.shown(shown, figures.runs, ended?.completed ?? 0, errors) : ""}</span>
      <span>
        {figures ? COPY.historyPage.charged(amount((figures.settled_micros ?? 0) / 1e6)) : ""}
        {" · "}
        <a class="history__link" href={hrefOf({ name: "bundles" })}>
          {COPY.historyPage.bundles}
        </a>
      </span>
    </footer>
  );
}

export function History({ hello, client, query, go = goTo, now = Date.now }: HistoryProps) {
  const asked = query.toString();
  const kits = Array.isArray(hello?.kits) ? hello.kits : [];
  const [runs, setRuns] = useState<HistoryRun[]>([]);
  const [more, setMore] = useState(false);
  const [figures, setFigures] = useState<Figures | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [words, setWords] = useState(query.get("words") ?? "");
  const { copied, copy, close } = useCopyCommand(client);
  // Which asking of the list an answer belongs to: a page asked for before the filter
  // changed is not added to the new list.
  const asking = useRef(0);
  // A chain being made: the runs picked in order, what the host found of them (or its refusal),
  // and what Bundle chain saved, said once the panel closes.
  const [chaining, setChaining] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [checked, setChecked] = useState<BundleSummary | null>(null);
  const [chainProblem, setChainProblem] = useState<string | null>(null);
  const [chainSaved, setChainSaved] = useState<string | null>(null);
  // Which picks an answer belongs to: a new pick, or the chain cancelled or started again, makes
  // the answer of the picks before it no one's.
  const checking = useRef(0);
  // One bundle written at a time: a second press while one is saved sends nothing.
  const [saving, setSaving] = useState(false);
  const savingNow = useRef(false);
  useEffect(() => {
    const mine = (checking.current += 1);
    // A bundle being written of the picks before is no longer these picks': its answer is
    // dropped, and these picks may be bundled.
    savingNow.current = false;
    setSaving(false);
    setChecked(null);
    setChainProblem(null);
    if (picked.length === 0) return;
    checkChain(client, picked).then(
      (found) => mine === checking.current && setChecked(found),
      (error: unknown) => mine === checking.current && setChainProblem(error instanceof ApiError ? error.message : String(error)),
    );
  }, [client, picked.join(",")]);
  const toggleChain = () => {
    checking.current += 1;
    savingNow.current = false;
    setSaving(false);
    setChaining(!chaining);
    setPicked([]);
    setChainSaved(null);
  };
  const bundlePicked = () => {
    if (!checked || savingNow.current) return;
    const mine = checking.current;
    const runs = picked;
    const name = chainFileName(runs);
    savingNow.current = true;
    setSaving(true);
    setChainProblem(null);
    const done = () => {
      if (mine !== checking.current) return false;
      savingNow.current = false;
      setSaving(false);
      return true;
    };
    bundleChain(client, runs).then(
      (blob) => {
        if (!done()) return;
        save(blob, name);
        setChaining(false);
        setPicked([]);
        setChainSaved(COPY.historyPage.chain.saved(name, runs.length, sizeWords(blob.size)));
      },
      (error: unknown) => {
        if (done()) setChainProblem(error instanceof ApiError ? error.message : String(error));
      },
    );
  };

  useEffect(() => {
    let live = true;
    const mine = (asking.current += 1);
    setLoading(false);
    setProblem(null);
    const said = (error: unknown) => live && setProblem(error instanceof ApiError ? error.message : String(error));
    listRuns(client, query).then(
      (page) => {
        if (!live || mine !== asking.current) return;
        setRuns(page.runs);
        setMore(page.more);
        setLoaded(true);
      },
      (error: unknown) => {
        if (!live || mine !== asking.current) return;
        // The rows of the filter before are not this filter's: none is shown under the refusal.
        setRuns([]);
        setMore(false);
        setLoaded(false);
        said(error);
      },
    );
    figuresOf(client, query).then((found) => live && setFigures(found), said);
    return () => {
      live = false;
    };
  }, [client, asked]);

  // The address holds the filter: a change of it is a new address, made from the address as
  // it is now, so two changes made one after the other both stand.
  // The words this page last put in the address: when the address comes back with them, it is
  // the page's own change, and the box (where more may have been typed since) keeps its words.
  const sent = useRef<string | null>(null);
  const set = (name: string, value: string) => {
    if (name === "words") sent.current = value;
    const hash = typeof location === "undefined" ? "" : location.hash;
    const current = hash.startsWith("#/history") ? new URLSearchParams(hash.split("?")[1] ?? "") : query;
    go(hrefOf({ name: "history", query: withFilter(current, name, value) }));
  };
  // The address's words changed from elsewhere (the top bar's History, Back, a link): the box
  // takes them. A change of another field (a kit picked while typing) leaves the box alone.
  const given = query.get("words") ?? "";
  const shown = useRef(given);
  useEffect(() => {
    if (given === shown.current) return;
    shown.current = given;
    const own = sent.current !== null && given === sent.current;
    sent.current = null;
    if (!own) setWords(given);
  }, [given]);
  useEffect(() => {
    if (words.trim() === (query.get("words") ?? "")) return;
    const timer = setTimeout(() => set("words", words.trim()), WORDS_WAIT_MS);
    return () => clearTimeout(timer);
  }, [words]);

  const later = () => {
    const last = runs[runs.length - 1];
    if (!last || loading) return;
    const mine = asking.current;
    setLoading(true);
    listRuns(client, query, last.run).then(
      (page) => {
        if (mine !== asking.current) return;
        setRuns((now) => [...now, ...page.runs.filter((one) => !now.some((seen) => seen.run === one.run))]);
        setMore(page.more);
        setLoading(false);
      },
      (error: unknown) => {
        if (mine !== asking.current) return;
        setLoading(false);
        setProblem(error instanceof ApiError ? error.message : String(error));
      },
    );
  };

  const toneOf = (kit: string | null | undefined): Tone | undefined => {
    const at = kits.findIndex((one) => one.id === kit);
    return at < 0 ? undefined : kitTone(at);
  };
  const kit = query.get("kit") ?? "";
  const task = query.get("task") ?? query.get("action") ?? "";
  const taskTitle = tasksOf(hello).find((one) => one.name === task)?.title ?? task;
  const time = now();
  const columns = COPY.historyPage.columns;
  return (
    <div class={`history${chaining ? " history--chaining" : ""}`}>
      <header class="history__head">
        <div class="history__words-head">
          <h1 class="history__title">{COPY.historyPage.title}</h1>
          <p class="history__line">{COPY.historyPage.line}</p>
        </div>
        <div class="history__filters">
          {task ? (
            <span class="history__task">
              {COPY.historyPage.task(taskTitle)}
              <button type="button" class="history__task-clear" aria-label={COPY.historyPage.allTasks} onClick={() => set(query.get("task") ? "task" : "action", "")}>
                ✕
              </button>
            </span>
          ) : null}
          <div class="history__kits" role="group" aria-label={COPY.historyPage.kits}>
            {[{ id: "", name: COPY.historyPage.allKits }, ...kits.map((one) => ({ id: one.id, name: one.name ?? one.id }))].map((one) => (
              <button type="button" key={one.id || "all"} class={`history__kit${one.id === kit ? " history__kit--on" : ""}`} aria-pressed={one.id === kit} onClick={() => set("kit", one.id)}>
                {one.name}
              </button>
            ))}
          </div>
          <select class="history__result" aria-label={COPY.historyPage.result} value={query.get("result") ?? ""} onChange={(event) => set("result", (event.currentTarget as HTMLSelectElement).value)}>
            <option value="">{`${COPY.historyPage.anyResult}`}</option>
            {RESULTS.map((result) => (
              <option key={result} value={result}>
                {COPY.historyPage.results[result] ?? result}
              </option>
            ))}
          </select>
          <input
            id="history-words"
            class="history__find"
            type="search"
            maxLength={200}
            placeholder={COPY.historyPage.words}
            aria-label={COPY.historyPage.words}
            value={words}
            onInput={(event) => setWords((event.currentTarget as HTMLInputElement).value)}
          />
          <select class="history__result history__result--replays" aria-label={COPY.historyPage.replays.label} value={query.get("replayed") === "exclude" ? "" : (query.get("replayed") ?? "")} onChange={(event) => set("replayed", (event.currentTarget as HTMLSelectElement).value)}>
            {REPLAYED.map((which) => (
              <option key={which} value={which === "exclude" ? "" : which}>
                {COPY.historyPage.replays[which]}
              </option>
            ))}
          </select>
          <Button pressed={chaining} onClick={toggleChain}>
            {chaining ? COPY.historyPage.chain.cancel : COPY.historyPage.chain.make}
          </Button>
        </div>
      </header>
      {chaining ? <Chaining picked={picked.length} checked={checked} saving={saving} problem={chainProblem} onBundle={bundlePicked} /> : null}
      {chainSaved && !chaining ? (
        <p class="history__saved" role="status">
          {chainSaved}
        </p>
      ) : null}
      {problem ? (
        <p class="history__problem" role="alert">
          {problem}
        </p>
      ) : null}
      {!loaded ? (
        problem ? null : <p class="history__empty">{COPY.historyPage.loading}</p>
      ) : runs.length === 0 ? (
        <p class="history__empty">{asked ? COPY.historyPage.noMatch : COPY.historyPage.none}</p>
      ) : (
        <div class="history__table">
          <div class="history__columns" aria-hidden="true">
            <span class="history__col history__col--made">{columns.made}</span>
            <span class="history__col history__col--task">{columns.task}</span>
            <span class="history__col history__col--asked">{columns.asked}</span>
            <span class="history__col history__col--outcome">{columns.outcome}</span>
            <span class="history__col history__col--num">{columns.time}</span>
            <span class="history__col history__col--num">{columns.cost}</span>
            <span class="history__col history__col--gap" />
            <span class="history__col history__col--when">{columns.when}</span>
            <span class="history__col history__col--actions" />
          </div>
          <div class="history__list" role="list" aria-label={COPY.historyPage.runs}>
            {runs.map((run) => (
              <div key={run.run} class="history__entry" role="listitem" data-run={run.run}>
                <Row client={client} run={run} tone={toneOf(run.kit)} now={time} copying={copied?.run === run.run} onCopy={() => copy(run.run)} />
                {chaining ? <Pick run={run.run} at={picked.indexOf(run.run)} onPick={() => setPicked((now) => pickInChain(now, run.run))} /> : null}
                {copied?.run === run.run ? <CommandShown copied={copied} onClose={close} /> : null}
              </div>
            ))}
          </div>
        </div>
      )}
      {more ? (
        <div class="history__more">
          <Button disabled={loading} onClick={later}>
            {COPY.historyPage.more}
          </Button>
        </div>
      ) : null}
      <Foot shown={runs.length} figures={figures} />
    </div>
  );
}
