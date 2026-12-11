// Bundles (plan mU, task B9a; frame D3.6; O1-75, O1-93): a bundle file dropped anywhere on
// the page, or chosen, read in the page for what it says it holds before anything is sent;
// Import, which the host reads whole and checks before it keeps anything, and which runs
// nothing; the bundles this store holds; and one shown: its steps and links, whether each
// replays as this build decides it, what it holds and withholds, Replay and Delete. Every
// word a bundle holds is put in as text.
import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError, artifactPath, type Client } from "../../api/client";
import { localStore } from "../../api/drafts";
import { BundleRow } from "../../components/BundleRow";
import { DropZone } from "../../components/DropZone";
import { COPY } from "../../copy/glossary";
import { middle } from "../../format";
import { hrefOf } from "../../shell/routes";
import {
  bundleName,
  chainOf,
  deleteBundle,
  importBundle,
  linksOf,
  listBundles,
  previewBytes,
  previewOf,
  saveChain,
  showBundle,
  sizeWords,
  titlesOf,
  type BundleSummary,
  type Preview,
} from "./bundling";

export interface BundlesProps {
  client: Client;
  digest?: string;
  /** Where the page goes; a test passes its own. */
  go?: (href: string) => void;
}

/** A file dropped or chosen: what it says it holds, or why it is no bundle. */
type Taken = { file: File; preview: Preview } | { file: File; refused: string };

export function Bundles({ client, digest, go = (href) => (window.location.hash = href) }: BundlesProps) {
  const [list, setList] = useState<BundleSummary[] | null>(null);
  const [shown, setShown] = useState<BundleSummary | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [taken, setTaken] = useState<Taken | null>(null);
  const [importing, setImporting] = useState(false);
  const [asked, setAsked] = useState(0);
  const asking = useRef(0);
  useEffect(() => {
    let live = true;
    listBundles(client).then(
      (found) => live && setList(found),
      (error: unknown) => live && setProblem(error instanceof ApiError ? error.message : String(error)),
    );
    return () => {
      live = false;
    };
  }, [client, asked]);
  useEffect(() => {
    const mine = (asking.current += 1);
    setShown(null);
    if (!digest) return;
    showBundle(client, digest).then(
      (found) => mine === asking.current && setShown(found),
      (error: unknown) => mine === asking.current && setProblem(error instanceof ApiError ? error.message : String(error)),
    );
  }, [client, digest, asked]);
  /** A file read for what it says it holds; nothing of it is sent. */
  const take = (files: File[]) => {
    const [file] = files;
    if (!file || importing) return;
    setProblem(null);
    void previewBytes(file).then(
      (head) => {
        const said = previewOf(head, file.name, file.size);
        setTaken("refused" in said ? { file, refused: said.refused } : { file, preview: said });
      },
      () => setTaken({ file, refused: COPY.bundles.refused }),
    );
  };
  const bring = () => {
    if (!taken || "refused" in taken || importing) return;
    setImporting(true);
    importBundle(client, taken.file).then(
      (summary) => {
        setImporting(false);
        setTaken(null);
        setAsked((n) => n + 1);
        go(hrefOf({ name: "bundles", digest: summary.digest }));
      },
      (error: unknown) => {
        setImporting(false);
        setTaken({ file: taken.file, refused: error instanceof ApiError ? error.message : String(error) });
      },
    );
  };
  const replay = (summary: Pick<BundleSummary, "digest" | "steps">) => {
    const store = localStore();
    const place = chainOf(store, summary.digest);
    if (!place || place.steps !== summary.steps.length) saveChain(store, { digest: summary.digest, steps: summary.steps.length, runs: [], stopped: false, at: Date.now(), titles: titlesOf(summary) });
    go(hrefOf({ name: "chain", digest: summary.digest }));
  };
  const remove = (summary: BundleSummary) => {
    deleteBundle(client, summary.digest).then(
      () => {
        setAsked((n) => n + 1);
        go(hrefOf({ name: "bundles" }));
      },
      (error: unknown) => setProblem(error instanceof ApiError ? error.message : String(error)),
    );
  };
  // A file dropped anywhere on the page is taken as one dropped on the frame.
  const onDrop = (event: DragEvent) => {
    if (event.defaultPrevented || !event.dataTransfer?.files?.length) return;
    event.preventDefault();
    take(Array.from(event.dataTransfer.files));
  };
  return (
    <div class="bundles-page" onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
      <header class="bundles-page__head">
        <h1 class="bundles-page__title">{COPY.bundles.title}</h1>
        <p class="bundles-page__said">{COPY.bundles.said}</p>
      </header>
      <div class="bundles-page__drop">
        <DropZone onFiles={take} />
      </div>
      {problem ? (
        <p class="bundles-page__problem" role="alert">
          {problem}
        </p>
      ) : null}
      <div class="bundles-page__body">
        <section class="bundles-list" aria-label={COPY.bundles.list}>
          <header class="bundles-list__head">
            <h2 class="bundles-list__title">{COPY.bundles.list}</h2>
            <span class="bundles-list__count">{list ? COPY.bundles.count(list.length) : ""}</span>
          </header>
          {list === null ? (
            <p class="bundles-list__none">{COPY.bundles.reading}</p>
          ) : list.length === 0 ? (
            <p class="bundles-list__none">{COPY.bundles.none}</p>
          ) : (
            <ul class="bundles-list__rows">
              {list.map((one) => (
                <li class={`bundles-list__row${one.digest === digest ? " bundles-list__row--on" : ""}`} key={one.digest} data-digest={one.digest}>
                  <Row client={client} summary={one} onReplay={() => replay(one)} onOpen={() => go(hrefOf({ name: "bundles", digest: one.digest }))} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside class="bundles-side">
          {taken ? <Taken taken={taken} importing={importing} onImport={bring} onCancel={() => setTaken(null)} /> : null}
          {!taken && shown ? <Shown summary={shown} onReplay={() => replay(shown)} onDelete={() => remove(shown)} /> : null}
          {!taken && !shown ? <Making /> : null}
        </aside>
      </div>
    </div>
  );
}

/** A bundle's row: its first picture when the store holds it, its name and what it holds. */
function Row({ client, summary, onReplay, onOpen }: { client: Client; summary: BundleSummary; onReplay: () => void; onOpen: () => void }) {
  const [picture, setPicture] = useState<string | undefined>(undefined);
  const first = summary.steps[0]?.inputs.find((input) => input.artifact)?.artifact ?? null;
  useEffect(() => {
    if (!first) return;
    const controller = new AbortController();
    let path: string;
    try {
      path = artifactPath(first, 96);
    } catch {
      return;
    }
    client.blobUrl(path, controller.signal).then(setPicture, () => setPicture(undefined));
    return () => controller.abort();
  }, [client, first]);
  const runs = summary.steps.reduce((sum, step) => sum + step.runs, 0);
  const title = summary.steps[0]?.title ?? summary.steps[0]?.action ?? "";
  const line = COPY.bundles.line(title, runs, summary.steps.length, summary.holds?.files ?? 0, summary.withheld?.length ?? 0);
  return (
    <BundleRow
      {...(picture ? { picture } : {})}
      name={bundleName(summary)}
      line={summary.bytes ? `${line} · ${sizeWords(summary.bytes)}` : line}
      from={COPY.bundles.from}
      when={middle(summary.digest, 18)}
      replayLabel={COPY.bundles.replay}
      showLabel={COPY.bundles.open}
      onReplay={onReplay}
      onShow={onOpen}
    />
  );
}

/** What a dropped file says it holds, and Import; or why it is no bundle, with nothing sent. */
function Taken({ taken, importing, onImport, onCancel }: { taken: Taken; importing: boolean; onImport: () => void; onCancel: () => void }) {
  if ("refused" in taken) {
    return (
      <section class="bundles-card bundles-card--refused" role="alert" aria-label={COPY.bundles.refused}>
        <h2 class="bundles-card__title">{COPY.bundles.refused}</h2>
        <p class="bundles-card__name">{taken.file.name}</p>
        <p class="bundles-card__line">{taken.refused}</p>
        <p class="bundles-card__note">{COPY.bundles.nothingSent}</p>
        <div class="bundles-card__buttons">
          <button type="button" class="button button--second" onClick={onCancel}>
            {COPY.bundles.preview.cancel}
          </button>
        </div>
      </section>
    );
  }
  const { preview } = taken;
  return (
    <section class="bundles-card bundles-card--preview" aria-label={preview.name}>
      <h2 class="bundles-card__title">{preview.name}</h2>
      <p class="bundles-card__line">{COPY.bundles.preview.facts(sizeWords(preview.size), preview.files, preview.withheld)}</p>
      <p class="bundles-card__caption">{COPY.bundles.preview.steps(preview.steps.length)}</p>
      <ol class="bundles-card__steps">
        {preview.steps.map((step, at) => (
          <li class="bundles-card__step" key={at}>
            {COPY.bundles.preview.step(at + 1, step.action ?? COPY.bundles.preview.unnamed, step.links)}
          </li>
        ))}
      </ol>
      <p class="bundles-card__note">{COPY.bundles.preview.said}</p>
      <div class="bundles-card__buttons">
        <button type="button" class="button button--second" onClick={onCancel}>
          {COPY.bundles.preview.cancel}
        </button>
        <button type="button" class="button button--main" disabled={importing} aria-busy={importing ? "true" : undefined} onClick={onImport}>
          {importing ? COPY.bundles.preview.importing : COPY.bundles.preview.import}
        </button>
      </div>
    </section>
  );
}

/** One bundle the store holds: its steps, links, what it holds and withholds; Replay and Delete. */
function Shown({ summary, onReplay, onDelete }: { summary: BundleSummary; onReplay: () => void; onDelete: () => void }) {
  const [asking, setAsking] = useState(false);
  const links = linksOf(summary);
  return (
    <section class="bundles-card bundles-card--shown" aria-label={bundleName(summary)}>
      <h2 class="bundles-card__title">{bundleName(summary)}</h2>
      <p class="bundles-card__line bundles-card__digest">{COPY.bundles.shown.checked(middle(summary.digest, 24), summary.bytes ? sizeWords(summary.bytes) : null)}</p>
      <ol class="bundles-card__steps">
        {summary.steps.map((step) => (
          <li class={`bundles-card__step${step.replayable ? "" : " bundles-card__step--not"}`} key={step.step}>
            <span class="bundles-card__mark" aria-hidden="true">
              {step.replayable ? "✓" : "✕"}
            </span>
            <span>
              {`${step.step + 1} · ${step.title ?? step.action ?? ""} · `}
              {step.replayable ? COPY.bundles.shown.replays(step.step + 1) : COPY.bundles.shown.not(step.step + 1, step.why ?? "")}
            </span>
          </li>
        ))}
      </ol>
      {links.length > 0 ? <p class="bundles-card__line">{COPY.bundles.shown.link(links.join(", "))}</p> : null}
      <p class="bundles-card__caption">{COPY.bundles.shown.holds}</p>
      <p class="bundles-card__line">{COPY.bundles.shown.holdsLine(summary.holds.records, summary.holds.files)}</p>
      <p class="bundles-card__caption">{COPY.bundles.shown.withholds}</p>
      {summary.withheld.length === 0 ? (
        <p class="bundles-card__line">{COPY.bundles.shown.nothing}</p>
      ) : (
        <ul class="bundles-card__steps">
          {summary.withheld.map((one, at) => (
            <li class="bundles-card__step bundles-card__step--not" key={at}>
              {COPY.bundles.shown.withheld(one.what, middle(one.run, 14), one.why)}
            </li>
          ))}
        </ul>
      )}
      {asking ? (
        <div class="bundles-card__ask" role="alert">
          <p class="bundles-card__line">{COPY.bundles.shown.ask}</p>
          <div class="bundles-card__buttons">
            <button type="button" class="button button--second" onClick={() => setAsking(false)}>
              {COPY.bundles.shown.keep}
            </button>
            <button type="button" class="button button--main bundles-card__danger" onClick={onDelete}>
              {COPY.bundles.shown.yes}
            </button>
          </div>
        </div>
      ) : (
        <div class="bundles-card__buttons">
          <button type="button" class="button button--second" onClick={() => setAsking(true)}>
            {COPY.bundles.shown.delete}
          </button>
          <button type="button" class="button button--main" onClick={onReplay}>
            {summary.steps.length > 1 ? COPY.bundles.shown.chain : COPY.bundles.shown.one}
          </button>
        </div>
      )}
    </section>
  );
}

/** How a bundle is made, while none is shown. */
function Making() {
  return (
    <section class="bundles-card bundles-card--making">
      <h2 class="bundles-card__title">{COPY.bundles.making}</h2>
      <ol class="bundles-making">
        {COPY.bundles.how.map((one, at) => (
          <li class="bundles-making__one" key={at}>
            <span class="bundles-making__number">{String(at + 1).padStart(2, "0")}</span>
            <span>
              {one.lead}
              <strong class="bundles-making__strong">{one.strong}</strong>
              {one.rest}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
