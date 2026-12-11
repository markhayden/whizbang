// Saved examples (frame D3b.1; plan mU, task B9b): `#/examples`, every example the store keeps,
// grouped in a side list by kit and by the tools' families, filtered by name, each a card with
// its picture, its name and line, and Open. Opening one fills in its task's form as a draft
// and runs nothing; when that task already has a draft not yet run, the card asks first, in
// place, and the draft is replaced only on Replace draft (O1-22). An example whose task this
// build no longer has says so and is not opened; it can be deleted.
import { useEffect, useState } from "preact/hooks";
import { ApiError, type Client } from "../../api/client";
import { localStore, saveDraft } from "../../api/drafts";
import { deleteExample, draftOfExample, EXAMPLES_LIMIT, listExamples, openExample, type Example } from "../../api/examples";
import type { Hello } from "../../api/types";
import { EmptyState } from "../../components/EmptyState";
import { ExampleCard } from "../../components/ExampleCard";
import { LoadingRows } from "../../components/LoadingRows";
import { COPY } from "../../copy/glossary";
import { hrefOf } from "../../shell/routes";
import { useStored } from "../homepage/StoredPicture";
import { groupsOf, lineOf, openingOf, shownExamples } from "./examples";

export interface ExamplesProps {
  client: Client;
  hello: Hello | null;
  go?: (hash: string) => void;
}

const go_ = (hash: string) => {
  window.location.hash = hash;
};

export function ExamplesPage({ client, hello, go = go_ }: ExamplesProps) {
  const [examples, setExamples] = useState<Example[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [group, setGroup] = useState("all");
  const [query, setQuery] = useState("");
  useEffect(() => {
    let live = true;
    listExamples(client).then(
      (listed) => live && setExamples(listed),
      (error: unknown) => live && setProblem(error instanceof ApiError ? error.message : String(error)),
    );
    return () => {
      live = false;
    };
  }, [client]);
  const all = examples ?? [];
  const groups = groupsOf(all, hello);
  const shown = shownExamples(all, hello, group, query);
  const entry = (one: (typeof groups)[number]) => (
    <button
      type="button"
      class={`examples-list__row${one.id === group ? " examples-list__row--on" : ""}${one.count === 0 ? " examples-list__row--none" : ""}`}
      aria-pressed={one.id === group}
      key={one.id}
      onClick={() => setGroup(one.id)}
    >
      <span>{one.label}</span>
      <span class="examples-list__count">{one.count === 0 && one.id !== "all" ? COPY.examples.none : one.count}</span>
    </button>
  );
  return (
    <div class="examples-page">
      <nav class="examples-list" aria-label={COPY.examples.title}>
        {groups.filter((one) => !one.tools).map(entry)}
        <div class="examples-list__caption">{COPY.examples.tools}</div>
        {groups.filter((one) => one.tools).map(entry)}
      </nav>
      <section class="examples-main" aria-labelledby="examples-title">
        <header class="examples-main__head">
          <div>
            <h1 id="examples-title" class="examples-main__title">
              {COPY.examples.title}
              <span class="examples-main__count">{COPY.examples.count(all.length, EXAMPLES_LIMIT.toLocaleString("en-US"))}</span>
            </h1>
            <p class="examples-main__said">{COPY.examples.said}</p>
          </div>
          <input class="examples-main__filter" type="search" placeholder={COPY.examples.filter} aria-label={COPY.examples.filter} value={query} onInput={(event) => setQuery((event.target as HTMLInputElement).value)} />
        </header>
        {problem ? (
          <p class="examples-main__problem" role="alert">
            {problem}
          </p>
        ) : examples === null ? (
          <LoadingRows />
        ) : all.length === 0 ? (
          <EmptyState title={COPY.examples.empty} said={COPY.examples.emptySaid} />
        ) : shown.length === 0 ? (
          <p class="examples-main__none">{COPY.examples.noneMatch}</p>
        ) : (
          <div class="examples-main__grid">
            {shown.map((example) => (
              <Card key={example.id} client={client} example={example} go={go} onGone={() => setExamples((now) => (now ?? []).filter((one) => one.id !== example.id))} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/** One example's card: Open, its in-place question, or that its task is gone. */
function Card({ client, example, go, onGone }: { client: Client; example: Example; go: (hash: string) => void; onGone: () => void }) {
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const picture = useStored(client, example.picture ?? null, 512);
  const formOf = () => hrefOf({ name: "kit", kit: example.kit || "tools", task: example.task });
  const open = (sure: boolean) => {
    if (busy) return;
    const store = localStore();
    const how = openingOf(example, store);
    if (how === "gone") return;
    if (how === "ask" && !sure) {
      setAsking(true);
      return;
    }
    setProblem(null);
    setBusy(true);
    openExample(client, example.id).then(
      (opened) => {
        const draft = draftOfExample(opened, Date.now());
        saveDraft(store, draft);
        go(hrefOf({ name: "kit", kit: draft.kit || "tools", task: draft.task }));
      },
      (error: unknown) => {
        setBusy(false);
        setAsking(false);
        setProblem(error instanceof ApiError ? error.message : String(error));
      },
    );
  };
  if (!example.known) {
    return (
      <article class="example example--gone" aria-label={example.name}>
        {picture ? <img class="example__picture" src={picture} alt="" /> : <span class="example__picture" />}
        <div class="example__foot">
          <div class="example__words">
            <span class="example__name">{example.name}</span>
            <span class="example__line">{COPY.examples.gone(example.task)}</span>
          </div>
          {deleting ? null : (
            <button type="button" class="example__open" onClick={() => setDeleting(true)}>
              {COPY.examples.remove}
            </button>
          )}
        </div>
        {deleting ? (
          <div class="example__ask" role="group" aria-label={example.name}>
            <p class="example__question">{COPY.examples.removeAsk}</p>
            <div class="example__buttons">
              <button
                type="button"
                class="example__button example__button--main"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  deleteExample(client, example.id).then(onGone, (error: unknown) => {
                    setBusy(false);
                    setProblem(error instanceof ApiError ? error.message : String(error));
                  });
                }}
              >
                {COPY.examples.remove}
              </button>
              <button type="button" class="example__button" onClick={() => setDeleting(false)}>
                {COPY.examples.keep}
              </button>
            </div>
          </div>
        ) : null}
        {problem ? (
          <p class="examples-main__problem" role="alert">
            {problem}
          </p>
        ) : null}
      </article>
    );
  }
  return (
    <div class="examples-main__card">
      <ExampleCard
        picture={picture}
        name={example.name}
        line={lineOf(example)}
        asking={asking ? (example.title ?? example.task) : undefined}
        onOpen={() => open(false)}
        onReplace={() => open(true)}
        onOpenDraft={() => go(formOf())}
      />
      {problem ? (
        <p class="examples-main__problem" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
