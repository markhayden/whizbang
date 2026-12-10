// An ended run's result on the run page (plan mU, task B4a): its family's answer, worked
// out from the record and, for a place, its location as the host serves it; the viewer that
// shows it; the right panel's facts and a finder's list; and export: Save picture writes the
// picture the run made as the host keeps it, Save mask the mask's weight as a grey picture
// (white is changed, black left alone, grey blends; what Mask only shows), both named by the
// run. Every text a run gave is put in as text.
import { useEffect, useState } from "preact/hooks";
import { artifactPath, IDENTITY, type Client } from "../../api/client";
import type { RunRecordView } from "../../api/resume";
import { Button } from "../../components/Button";
import { COPY } from "../../copy/glossary";
import { answerOf, editMain, plainShows } from "../../families/answers";
import { familyOf, inputsOf, type Answer, type Main } from "../../families/family";
import { locationOf, placeOf, type Place } from "../../families/places/answer";
import { greyOf, weightOf } from "./maskview";
import { pick, usePicked } from "./picked";
import { readPlanes } from "./planes";
import { Viewer } from "./Viewer";

/** Each location read, once a page: three places of the page ask for the same one. */
const places = new Map<string, Promise<Place | null>>();

/**
 * A location's shape, as the host serves it, or null when it is none. It is read through the
 * client's artifact fetches, so it takes one of the tab's two places for pictures (and waits
 * out a 429) as a picture does.
 */
function usePlace(client: Client, id: string | null): Place | null {
  const [place, setPlace] = useState<Place | null>(null);
  useEffect(() => {
    setPlace(null);
    if (!id || !IDENTITY.test(id)) return;
    let gone = false;
    let asked = places.get(id);
    if (!asked) {
      asked = client
        .artifactBytes(artifactPath(id))
        .then((blob) => blob.text())
        .then((text) => JSON.parse(text) as unknown)
        .then(placeOf, () => {
          places.delete(id);
          return null;
        });
      places.set(id, asked);
    }
    void asked.then((read) => !gone && setPlace(read));
    return () => {
      gone = true;
    };
  }, [client, id]);
  return place;
}

/** What a result shows: its family's answer when it has one, and its place. */
export function useResult(client: Client, record: RunRecordView | null): { answer: Answer | null; place: Place | null } {
  const family = familyOf(record?.action);
  const placeId = record ? (family === "places" ? locationOf(record) : (inputsOf(record, "location")[0]?.id ?? null)) : null;
  const place = usePlace(client, placeId);
  return { answer: record ? answerOf(record, { place }) : null, place };
}

/** The main button of a result: its family's, or an edit task's Save picture. */
export function mainOf(record: RunRecordView, answer: Answer | null): Main | null {
  return answer ? answer.main : editMain(record);
}

/** A file the page hands the browser to keep. */
function download(blob: Blob, name: string): void {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 0);
}

/** A file's name from the run's words: letters, digits and dashes. */
export function fileName(...parts: string[]): string {
  const name = parts
    .map((part) => part.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""))
    .filter(Boolean)
    .join("-")
    .slice(0, 80);
  return `${name || "whizbang"}.png`;
}

/** The mask's weight as a grey PNG: what Save mask writes. */
export async function maskPng(client: Client, mask: string): Promise<Blob> {
  // The planes are held only while they are read: once given up, the client lets their
  // addresses go as it lets any picture's go (before, three were held for every save).
  const holding = new AbortController();
  let planes: Awaited<ReturnType<typeof readPlanes>>;
  try {
    planes = await readPlanes(client, mask, holding.signal);
  } finally {
    holding.abort();
  }
  const canvas = document.createElement("canvas");
  canvas.width = planes.width;
  canvas.height = planes.height;
  canvas.getContext("2d")?.putImageData(new ImageData(greyOf(weightOf(planes)), planes.width, planes.height), 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("the mask could not be drawn");
  return blob;
}

/** Save picture, Save cut-out or Save mask: the file kept, or why not. */
export function SaveButton({ client, record, main, kind = "main" }: { client: Client; record: RunRecordView; main: Main & { of: string }; kind?: "main" | "second" }) {
  const [state, setState] = useState<"idle" | "saving" | string>("idle");
  const save = async () => {
    setState("saving");
    try {
      const short = record.run.replace(/^r-/, "").slice(0, 8);
      if (main.kind === "save-mask") download(await maskPng(client, main.of), fileName(record.action ?? "", main.label.replace(/^Save /, ""), short));
      else download(await client.artifactBytes(artifactPath(main.of)), fileName(record.action ?? "", main.kind === "save-cutout" ? "cut-out" : "", short));
      setState("idle");
    } catch (error) {
      setState(COPY.result.save.failed(error instanceof Error ? error.message : String(error)));
    }
  };
  return (
    <>
      <Button kind={kind} disabled={state === "saving"} onClick={() => void save()}>
        {state === "saving" ? COPY.result.save.saving : main.label}
      </Button>
      {state !== "idle" && state !== "saving" ? (
        <span class="result-save__said" role="alert">
          {state}
        </span>
      ) : null}
    </>
  );
}

/** The result's viewer, as its family shows it. */
export function ResultViewer({ client, record }: { client: Client; record: RunRecordView }) {
  const { answer, place } = useResult(client, record);
  const picked = usePicked(record.run);
  if (answer) {
    const one = answer.tool === "labels";
    return (
      <Viewer
        key={record.run}
        client={client}
        shows={answer.shows}
        faint={answer.faint}
        found={answer.found}
        picked={one ? (picked ?? 0) : picked}
        one={one}
        place={place}
        layerKey={answer.key}
        tool={answer.tool}
      />
    );
  }
  const shows = plainShows(record);
  return <Viewer key={record.run} client={client} shows={shows} place={place} layerKey={shows.key} tool={familyOf(record.action) === "edit" ? "edit" : ""} />;
}

/** The right panel's facts of a result, and a finder's list: a row shows that one, the others faint. */
export function ResultFacts({ client, record }: { client: Client; record: RunRecordView }) {
  const { answer } = useResult(client, record);
  const picked = usePicked(record.run);
  if (!answer) return null;
  const one = answer.tool === "labels";
  const current = one ? (picked ?? 0) : picked;
  return (
    <>
      {answer.facts.map((fact) => (
        <div class="run-side__line" key={fact.label}>
          <dt>{fact.label}</dt>
          <dd class={fact.weak ? "run-side__weak" : undefined}>{fact.value}</dd>
        </div>
      ))}
      {answer.found.length > 0 || answer.missing.length > 0 ? (
        <div class="result-found">
          <div class="run-side__caption result-found__caption">
            <span>{one ? COPY.result.finding.classes : COPY.result.finding.list}</span>
            {!one && current !== null ? (
              <button type="button" class="result-found__all" onClick={() => pick(record.run, null)}>
                {COPY.result.finding.all}
              </button>
            ) : null}
          </div>
          <ul class="result-found__list">
            {answer.found.map((thing, index) => (
              <li key={thing.mask}>
                <button type="button" class={`result-found__row${current === index ? " result-found__row--on" : ""}`} aria-pressed={current === index} aria-label={COPY.result.finding.show(`${thing.number} · ${thing.name}`)} onClick={() => pick(record.run, current === index && !one ? null : index)}>
                  <span class="result-found__name">{one ? thing.name : `${thing.number} · ${thing.name}`}</span>
                  <span class={`result-found__figures${thing.weak ? " result-found__figures--weak" : ""}`}>{thing.figures}</span>
                </button>
              </li>
            ))}
            {answer.missing.map((thing) => (
              <li class="result-found__missing" key={`missing-${thing.name}`}>
                <span class="result-found__name">{thing.name}</span>
                <span class="result-found__figures result-found__figures--weak">{thing.said}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
