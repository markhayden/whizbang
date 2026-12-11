// A chain's card at the top of a step's result (plan mU, task B9a; frame D3.9; carried from
// ui/src/components/ChainCard.tsx): when the run is a step of a chain the page keeps, Continue
// opens the chain on its next step, whose linked inputs the host binds to this run's outputs;
// Stop leaves the chain, its runs kept; the last step says the chain is done and bundles the
// new chain, and Compare last step sets its new run beside the one the bundle recorded, when this
// store holds that run. Nothing here starts a run.
import { useEffect, useState } from "preact/hooks";
import { ApiError, type Client } from "../../api/client";
import { localStore } from "../../api/drafts";
import { COPY } from "../../copy/glossary";
import { hrefOf } from "../../shell/routes";
import { bundleChain, chainFileName, chainOfRun, recordedRunOf, saveChain, saveFile, sizeWords } from "../bundles/bundling";
import "../bundles/bundles.css";

export function ChainCard({ client, run, title }: { client: Client; run: string; title?: string | null }) {
  const [found, setFound] = useState(() => chainOfRun(localStore(), run));
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The run the bundle recorded for the last step, once this store is known to hold it: only
  // then is it compared with the new one.
  const [original, setOriginal] = useState<string | null>(null);
  const digest = found?.place.digest ?? null;
  const last = found ? found.step >= found.place.steps - 1 : false;
  useEffect(() => {
    let live = true;
    setOriginal(null);
    if (!found || !digest || !last) return;
    recordedRunOf(client, digest, found.step).then(
      (recorded) => live && setOriginal(recorded),
      () => live && setOriginal(null),
    );
    return () => {
      live = false;
    };
  }, [client, digest, last, found?.step]);
  if (!found) return null;
  const { place, step } = found;
  const named = (at: number) => place.titles?.[at] ?? (at === step ? title : null) ?? "";
  const chain = hrefOf({ name: "chain", digest: place.digest });
  if (last) {
    const runs = place.runs.filter((one): one is string => typeof one === "string");
    const write = () => {
      const name = chainFileName(runs);
      setSaid(null);
      setProblem(null);
      bundleChain(client, runs).then(
        (blob) => {
          saveFile(blob, name);
          setSaid(COPY.chainReplay.saved(name, runs.length, sizeWords(blob.size)));
        },
        (error: unknown) => setProblem(error instanceof ApiError ? error.message : String(error)),
      );
    };
    return (
      <section class="chain-card" aria-label={COPY.chainReplay.card.label}>
        <h2 class="chain-card__title">{COPY.chainReplay.card.done}</h2>
        <p class="chain-card__line">{COPY.chainReplay.card.last(place.steps)}</p>
        <div class="chain-card__buttons">
          <a class="button button--second" href={chain}>
            {COPY.chainReplay.card.open}
          </a>
          {original && original !== run ? (
            <a class="button button--second" href={hrefOf({ name: "compare", baseline: original, attempt: run })}>
              {COPY.chainReplay.card.compare}
            </a>
          ) : null}
          <button type="button" class="button button--second" onClick={write}>
            {COPY.chainReplay.bundleNew}
          </button>
        </div>
        {said ? (
          <p class="chain-card__line" role="status">
            {said}
          </p>
        ) : null}
        {problem ? (
          <p class="chain-card__line" role="alert">
            {problem}
          </p>
        ) : null}
      </section>
    );
  }
  const stop = () => {
    const stopped = { ...place, stopped: true, at: Date.now() };
    saveChain(localStore(), stopped);
    setFound({ place: stopped, step });
  };
  return (
    <section class="chain-card" aria-label={COPY.chainReplay.card.label}>
      <h2 class="chain-card__title">{COPY.chainReplay.card.ended(step + 1, named(step))}</h2>
      <p class="chain-card__line">{place.stopped ? COPY.chainReplay.card.stopped : COPY.chainReplay.card.next(step + 2, named(step + 1))}</p>
      <div class="chain-card__buttons">
        {place.stopped ? (
          <a class="button button--second" href={chain}>
            {COPY.chainReplay.card.open}
          </a>
        ) : (
          <>
            <a class="button button--main" href={chain}>
              {COPY.chainReplay.card.continue(step + 2)}
            </a>
            <button type="button" class="button button--second" onClick={stop}>
              {COPY.chainReplay.card.stop}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
