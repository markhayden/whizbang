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
import { AttemptsPanel } from "../../components/AttemptsPanel";
import { figure, scaleWords, worstSpots } from "../../components/chart/chart";
import { Findings } from "../../components/Findings";
import { Legend, SpotNumber, termOf, type Series as LegendSeries } from "../../components/Legend";
import { checkedOfRecord } from "../../families/checking/answer";
import { attemptLines, attemptsOf } from "../../families/edit/attempts";
import { measureName } from "../../families/measuring/answer";
import { answerOf, editMain, plainShows, type Read } from "../../families/answers";
import type { Band, ToneRamp } from "../../families/bands/answer";
import { familyOf, inputsOf, numberArgument, outputPanes, outputsOf, type Answer, type Main, type Pane } from "../../families/family";
import type { PlanData } from "../../families/geometry/answer";
import { dataPath, maskDataPath, useReadings } from "../../families/read";
import { useSeries } from "./Panes";
import { locationOf, placeOf, type Place } from "../../families/places/answer";
import { greyOf, weightOf } from "./maskview";
import { pick, share, usePicked, useShared } from "./picked";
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

/** What a B4b family reads beside its record (H1's routes): a band, a plan, a ramp's mask, a measure's series. */
function readsOf(record: RunRecordView | null): { data: string[]; maskData: string | null; series: string[] } {
  const none = { data: [], maskData: null, series: [] };
  if (!record || record.outcome !== "completed") return none;
  const family = familyOf(record.action);
  if (family === "measuring") return { ...none, series: outputsOf(record, "series").map((one) => one.id) };
  if (family === "bands") {
    if (record.action === "ramp") return { ...none, maskData: outputsOf(record, "mask")[0]?.id ?? null };
    return { ...none, data: [...outputsOf(record, "band_profile"), ...inputsOf(record, "band_profile")].map((one) => one.id).slice(0, 1) };
  }
  if (record.action === "cut") return { ...none, data: outputsOf(record, "plan").map((one) => one.id).slice(0, 1) };
  return none;
}

/** What a result shows: its family's answer when it has one, and its place. */
export function useResult(client: Client, record: RunRecordView | null): { answer: Answer | null; place: Place | null } {
  const family = familyOf(record?.action);
  const placeId = record ? (family === "places" ? locationOf(record) : (inputsOf(record, "location")[0]?.id ?? null)) : null;
  const place = usePlace(client, placeId);
  const reads = readsOf(record);
  const readings = useReadings(client, [...reads.data.map(dataPath), ...(reads.maskData ? [maskDataPath(reads.maskData)] : [])]);
  const { series } = useSeries(client, reads.series);
  const data = reads.data.map((id) => readings[dataPath(id)]).find((one) => one && !(one instanceof Error)) as { type?: string } | undefined;
  const maskData = reads.maskData ? (readings[maskDataPath(reads.maskData)] as { profile?: { band?: Band } | null; prescriptions?: Array<{ kind?: string }> } | Error | undefined) : undefined;
  const read: Read = { place };
  if (data?.type === "band_profile") read.band = data as Band;
  if (data?.type === "plan") read.plan = data as PlanData;
  if (maskData && !(maskData instanceof Error)) {
    read.band = maskData.profile?.band ?? null;
    read.ramp = (maskData.prescriptions?.find((one) => one.kind === "tone_ramp") as ToneRamp | undefined) ?? null;
  }
  if (reads.series.length > 0 && series.length > 0) read.spots = worstSpots(series);
  return { answer: record ? answerOf(record, read) : null, place };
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
        panes={answer.views}
        opens={answer.opens}
        run={record.run}
      />
    );
  }
  const shows = plainShows(record);
  return <Viewer key={record.run} client={client} shows={shows} place={place} layerKey={shows.key} tool={familyOf(record.action) === "edit" ? "edit" : ""} panes={madePanes(record, shows)} run={record.run} />;
}

/** Every picture and mask a run made beyond the viewer's own two, each labelled (O1-30). */
export function madePanes(record: RunRecordView, shows: { after: string | null; mask: string | null }): Pane[] {
  const made = record.outputs.filter((one) => !one.port.startsWith("until_") && (one.type === "image" || one.type === "mask"));
  return made.length <= 1 ? [] : outputPanes(record, [shows.after, shows.mask]);
}

/** The right panel's facts of a result, and a finder's list: a row shows that one, the others faint. */
export function ResultFacts({ client, record }: { client: Client; record: RunRecordView }) {
  const { answer } = useResult(client, record);
  const picked = usePicked(record.run);
  if (!answer) return null;
  const one = answer.tool === "labels";
  const family = familyOf(record.action);
  const extra =
    family === "checking" ? <CheckedList record={record} /> : family === "edit" && attemptsOf(record) ? <AttemptsPanel {...attemptsPanelOf(record)} /> : family === "measuring" && outputsOf(record, "series").length > 0 ? <SeriesLegend client={client} record={record} /> : null;
  const current = one ? (picked ?? 0) : picked;
  return (
    <>
      {answer.facts.map((fact) => (
        <div class="run-side__line" key={fact.label}>
          <dt>{fact.label}</dt>
          <dd class={fact.weak ? "run-side__weak" : undefined}>{fact.value}</dd>
        </div>
      ))}
      {extra}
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

/** A loop's attempts for the right panel (D2.3, D2.4). */
function attemptsPanelOf(record: RunRecordView): { ran: number; asked: number; lines: ReturnType<typeof attemptLines> } {
  const attempts = attemptsOf(record)!;
  const asked = numberArgument(record, "attempts") ?? attempts.list.length;
  return { ran: attempts.list.length, asked, lines: attemptLines(record, attempts) };
}

/** What a check checked (06): each question with the judge's answer and how sure, and its places. */
function CheckedList({ record }: { record: RunRecordView }) {
  const checked = checkedOfRecord(record);
  if (checked.length === 0) return null;
  return (
    <div class="result-checked">
      <Findings findings={checked} title={COPY.result.checking.title(checked.length)} />
    </div>
  );
}

/** The measure chart's legend, which is its filter, and its worst spots (07b). */
function SeriesLegend({ client, record }: { client: Client; record: RunRecordView }) {
  const { series } = useSeries(client, outputsOf(record, "series").map((one) => one.id));
  const on = useShared<boolean[]>(record.run, "series", []);
  if (series.length === 0) return null;
  const shown = series.map((_, index) => on[index] !== false);
  const spots = worstSpots(series.filter((_, index) => shown[index]));
  const rows: LegendSeries[] = series.map((one, index) => {
    const spot = spots.find((s) => s.series === one.name);
    return { name: measureName(one.name), term: termOf(one.name), typical: one.kind === "usual" ? figure(one.scale) : "0", worst: one.worst ? figure(one.worst.value) : "—", on: shown[index]!, ...(spot ? { spot: spot.number } : {}) };
  });
  // A series not measured against its usual says so under the legend (the 95th percentile is 0).
  const notes = series.filter((one) => one.kind !== "usual").map((one) => `${measureName(one.name)}: ${scaleWords(one)}`);
  return (
    <div class="result-legend">
      <Legend series={rows} onToggle={(name) => share(record.run, "series", series.map((one, index) => (measureName(one.name) === name ? !shown[index] : shown[index])))} />
      {notes.map((note) => (
        <p class="result-legend__note" key={note}>
          {note}
        </p>
      ))}
      {spots.length > 0 ? (
        <ol class="result-spots" aria-label={COPY.result.measuring.spots}>
          {spots.map((spot) => (
            <li class="result-spots__one" key={spot.number}>
              <SpotNumber number={spot.number} />
              <span class="result-spots__said">{COPY.result.measuring.spot(measureName(spot.series), figure(spot.times), figure(spot.value))}</span>
              <span class="result-spots__row">{COPY.chart.row(spot.row)}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
