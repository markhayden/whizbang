// Compare two saved runs (frame D3.7; plan mU, task B9b): `#/compare/<baseline>/<attempt>`, three
// columns. The left panel names the two runs, the baseline pinned (Clear lets it go) and the
// attempt (Swap makes it the baseline), with the way to each run; the main column shows their
// pictures at one zoom, side by side, swiped or as their difference; the right panel lists
// what differs, grouped as asked, resolved, and inputs and outcome, Show all putting back the
// rows that are the same. The pin is the address's baseline and is kept in the browser too
// (src/api/compare.ts), so a reload and the next run opened find it. `#/compare/<baseline>`
// alone names the baseline and says how to pick an attempt. It says what differs, never
// which is better.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { ApiError, type Client } from "../../api/client";
import { fetchCompare, savePin, type CompareSide, type Compared } from "../../api/compare";
import { localStore } from "../../api/drafts";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { Segmented } from "../../components/Segmented";
import { COPY } from "../../copy/glossary";
import { dollars, elapsed, middle } from "../../format";
import { hrefOf } from "../../shell/routes";
import { useStored } from "../homepage/StoredPicture";
import { decodeSize, usePicture } from "../result/Viewer";
import { differenceOf, drawnSize, fitZoom, swipeClip, type Room } from "../result/views";
import { differing, endedWords, groupsOf, keepPin, pictureOf, shownGroups, swapped } from "./compare";

export interface CompareProps {
  client: Client;
  baseline: string;
  attempt?: string;
}

type Read = { compared: Compared | null; problem: string | null };

/** One read of a comparison shared by the three columns, kept while its address is open. */
const reads = new Map<string, Promise<Compared>>();

function useCompared({ client, baseline, attempt }: CompareProps): Read {
  const [read, setRead] = useState<Read>({ compared: null, problem: null });
  useEffect(() => {
    if (!attempt) return;
    const key = `${baseline}/${attempt}`;
    let asked = reads.get(key);
    if (!asked) {
      asked = fetchCompare(client, baseline, attempt);
      reads.set(key, asked);
      asked.catch(() => reads.delete(key));
      // Read again on the next visit: another run may have been deleted meanwhile.
      setTimeout(() => reads.delete(key), 2_000);
    }
    let live = true;
    asked.then(
      (compared) => {
        if (!live) return;
        keepPin(localStore(), compared.baseline.run, compared.action);
        setRead({ compared, problem: null });
      },
      (error: unknown) => live && setRead({ compared: null, problem: error instanceof ApiError ? error.message : String(error) }),
    );
    return () => {
      live = false;
    };
  }, [client, baseline, attempt]);
  return read;
}

/** "22:58": the time of day a run started. */
function clock(ms: number | null | undefined): string {
  if (typeof ms !== "number") return "";
  const at = new Date(ms);
  return `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
}

function RunCard({ client, side }: { client: Client; side: CompareSide }) {
  const picture = useStored(client, pictureOf(side), 96);
  const facts = [clock(side.start_ms), typeof side.time_ms === "number" ? elapsed(side.time_ms) : "", dollars(side.cost.total)].filter(Boolean).join(" · ");
  return (
    <a class="compare-card" href={hrefOf({ name: "run", id: side.run })}>
      <span class="compare-card__thumb">{picture ? <img src={picture} alt="" /> : null}</span>
      <span class="compare-card__words">
        <span class="compare-card__title">{`${side.title ?? side.action} · ${endedWords(side)}`}</span>
        <span class="compare-card__facts">{facts}</span>
        <span class="compare-card__run">{middle(side.run, 24)}</span>
      </span>
    </a>
  );
}

export function CompareRuns(props: CompareProps) {
  const { compared, problem } = useCompared(props);
  const clear = () => {
    savePin(localStore(), null);
    window.location.hash = hrefOf({ name: "run", id: props.attempt ?? props.baseline });
  };
  return (
    <div class="compare-runs">
      <header class="compare-runs__head">
        <h1 class="compare-runs__title">{COPY.compare.title}</h1>
        <p class="compare-runs__said">{COPY.compare.said}</p>
      </header>
      <section class="compare-runs__side" aria-label={COPY.compare.baseline}>
        <div class="compare-runs__label">
          <span class="compare-runs__dot compare-runs__dot--baseline" />
          {COPY.compare.pinned}
          <button type="button" class="compare-runs__act" onClick={clear}>
            {COPY.compare.clear}
          </button>
        </div>
        {compared ? <RunCard client={props.client} side={compared.baseline} /> : <p class="compare-runs__run">{middle(props.baseline, 24)}</p>}
      </section>
      {props.attempt ? (
        <section class="compare-runs__side" aria-label={COPY.compare.attempt}>
          <div class="compare-runs__label">
            <span class="compare-runs__dot compare-runs__dot--attempt" />
            {COPY.compare.attempt}
            {compared ? (
              <a class="compare-runs__act" href={swapped(compared)}>
                {`⇅ ${COPY.compare.swap}`}
              </a>
            ) : null}
          </div>
          {compared ? <RunCard client={props.client} side={compared.attempt} /> : <p class="compare-runs__run">{middle(props.attempt, 24)}</p>}
        </section>
      ) : null}
      <p class="compare-runs__how">{props.attempt ? COPY.compare.how : COPY.compare.pick}</p>
      {problem ? (
        <p class="compare-runs__problem" role="alert">
          {problem}
        </p>
      ) : null}
      <div class="compare-runs__foot">
        {props.attempt ? <Button href={hrefOf({ name: "run", id: props.attempt })}>{COPY.compare.openAttempt}</Button> : null}
        <Button href={hrefOf({ name: "run", id: props.baseline })}>{COPY.compare.openBaseline}</Button>
      </div>
    </div>
  );
}

/** The room the stage gives, measured as it changes. */
function useRoom(): [preact.RefObject<HTMLDivElement>, Room] {
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<Room>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setRoom({ width: element.clientWidth, height: element.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  return [ref, room];
}

type Mode = "side" | "swipe" | "difference";

/** The difference of two pictures, drawn at the baseline's size. */
function Difference({ before, after, width, height }: { before: string; after: string; width: number; height: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    const load = (src: string) =>
      new Promise<HTMLImageElement>((done, fail) => {
        const image = new Image();
        image.onload = () => done(image);
        image.onerror = () => fail(new Error("not a picture"));
        image.src = src;
      });
    Promise.all([load(before), load(after), decodeSize(before)]).then(
      ([a, b, size]) => {
        const target = canvas.current;
        if (!live || !target) return;
        const read = (image: HTMLImageElement) => {
          const scratch = document.createElement("canvas");
          scratch.width = size.width;
          scratch.height = size.height;
          const context = scratch.getContext("2d")!;
          context.drawImage(image, 0, 0, size.width, size.height);
          return context.getImageData(0, 0, size.width, size.height).data;
        };
        target.width = size.width;
        target.height = size.height;
        target.getContext("2d")!.putImageData(new ImageData(differenceOf(read(a), read(b)), size.width, size.height), 0, 0);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [before, after]);
  return <canvas ref={canvas} class="compare-stage__difference" style={{ width: `${width}px`, height: `${height}px` }} aria-label={COPY.compare.difference} />;
}

export function CompareMain(props: CompareProps) {
  const { compared, problem } = useCompared(props);
  const [mode, setMode] = useState<Mode>("side");
  const [cut, setCut] = useState(50);
  const [ref, room] = useRoom();
  const before = usePicture(props.client, compared ? pictureOf(compared.baseline) : null);
  const after = usePicture(props.client, compared ? pictureOf(compared.attempt) : null);
  if (!props.attempt) return <EmptyState title={COPY.compare.title} said={COPY.compare.pick} action={{ label: COPY.compare.openBaseline, href: hrefOf({ name: "run", id: props.baseline }) }} />;
  if (problem) return <EmptyState title={COPY.compare.title} said={problem} action={{ label: COPY.compare.openAttempt, href: hrefOf({ name: "run", id: props.attempt }) }} />;
  const width = before.width || after.width;
  const height = before.height || after.height;
  const across = mode === "side" ? 2 : 1;
  // Each side drawn at one size, the baseline's, so one zoom holds for both.
  // The room less its padding (22 a side, 20 above and below) and the captions' line.
  const size = drawnSize(width || 1, height || 1, fitZoom(width, height, { width: Math.max(0, room.width - 44 - (across - 1) * 14), height: Math.max(0, room.height - 40 - 30) }, across));
  const figure = (side: CompareSide, shown: typeof before, label: string) => (
    <figure class="compare-stage__figure" style={{ width: `${size.width}px` }}>
      <div class="compare-stage__frame" style={{ width: `${size.width}px`, height: `${size.height}px` }}>
        {shown.src ? <img src={shown.src} alt={label} width={size.width} height={size.height} /> : <span class="compare-stage__none">{shown.problem ?? COPY.compare.noPicture}</span>}
        <span class="compare-stage__tag">{`${label.toUpperCase()} · ${clock(side.start_ms)}`}</span>
      </div>
      <figcaption class={`compare-stage__caption compare-stage__caption--${label.toLowerCase()}`}>{[endedWords(side), side.verdict?.why].filter(Boolean).join(" · ")}</figcaption>
    </figure>
  );
  return (
    <div class="compare-stage">
      <div class="compare-stage__bar">
        <Segmented
          label={COPY.compare.views}
          current={mode}
          segments={[
            { id: "side", label: COPY.compare.side },
            { id: "swipe", label: COPY.compare.swipe },
            { id: "difference", label: COPY.compare.difference },
          ]}
          onPick={(id) => setMode(id as Mode)}
        />
        <span class="compare-stage__size">{width && height ? `${width} × ${height}` : ""}</span>
      </div>
      <div class="compare-stage__room" ref={ref}>
        {!compared ? (
          <p class="compare-stage__reading">{COPY.compare.reading}</p>
        ) : !width ? (
          <p class="compare-stage__reading">{before.problem ?? after.problem ?? COPY.compare.reading}</p>
        ) : mode === "side" ? (
          <div class="compare-stage__sides">
            {figure(compared.baseline, before, "Baseline")}
            {figure(compared.attempt, after, "Attempt")}
          </div>
        ) : mode === "swipe" ? (
          <div class="compare-stage__swipe" style={{ width: `${size.width}px`, height: `${size.height}px` }}>
            {after.src ? <img src={after.src} alt="Attempt" width={size.width} height={size.height} /> : null}
            {before.src ? <img class="compare-stage__top" src={before.src} alt="Baseline" width={size.width} height={size.height} style={{ clipPath: swipeClip(cut) }} /> : null}
            <input class="compare-stage__slider" type="range" min={0} max={100} value={cut} aria-label={COPY.compare.swipeLabel} onInput={(event) => setCut(Number((event.target as HTMLInputElement).value))} />
          </div>
        ) : before.src && after.src ? (
          <Difference before={before.src} after={after.src} width={size.width} height={size.height} />
        ) : null}
      </div>
    </div>
  );
}

export function CompareDiffers(props: CompareProps) {
  const { compared } = useCompared(props);
  const [all, setAll] = useState(false);
  if (!compared) return <p class="compare-differs__reading">{props.attempt ? COPY.compare.reading : COPY.compare.pick}</p>;
  const groups = groupsOf(compared);
  const shown = shownGroups(groups, all);
  return (
    <div class="compare-differs">
      <div class="compare-differs__head">
        <span class="compare-differs__title">{COPY.compare.differs}</span>
        <button type="button" class="compare-differs__all" aria-pressed={all} onClick={() => setAll(!all)}>
          {all ? COPY.compare.onlyDiffers : COPY.compare.showAll}
        </button>
      </div>
      <div class="compare-differs__columns" aria-hidden="true">
        <span />
        <span class="compare-differs__baseline">{COPY.compare.baseline}</span>
        <span class="compare-differs__attempt">{COPY.compare.attempt}</span>
      </div>
      {differing(groups) === 0 && !all ? <p class="compare-differs__none">{COPY.compare.nothingDiffers}</p> : null}
      {shown.map((group) => (
        <section class="compare-differs__group" aria-label={group.title} key={group.title}>
          <h2 class="compare-differs__group-title">{group.title}</h2>
          {group.lines.map((one) => (
            <div class={`compare-differs__row${one.differs ? " compare-differs__row--differs" : ""}`} data-differs={one.differs ? "true" : "false"} key={`${group.title}-${one.name}`}>
              <span class="compare-differs__name">{one.name}</span>
              <span class="compare-differs__value" title={one.baseline}>
                {one.baseline}
              </span>
              <span class={`compare-differs__value${one.differs ? "" : " compare-differs__value--same"}`} title={one.attempt}>
                {one.differs ? one.attempt : COPY.compare.same}
              </span>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
