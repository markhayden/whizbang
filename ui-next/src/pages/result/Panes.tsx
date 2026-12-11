// The views of task B4b's families (plan mU, task B4b; frames 07b, D1.6–D1.8, D2.1–D2.4, 06),
// drawn in the viewer's stage at fit: a picture the run was given or made, or kept as a
// diagnostic; the measure chart beside the picture it measured, row for row; a band on its
// canvas with its half-widths beside it; where a part sits on the whole (dashed, not drawn
// by a person, so no handles); a panorama's seam, its two ends meeting in the middle; a
// check's numbered places; and a loop's attempts side by side. Every number drawn is the
// record's or the host's data; every picture comes through the client's artifact fetches.
import type { ComponentChildren } from "preact";
import { createContext } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";
import { artifactPath, overlayPath, type Client } from "../../api/client";
import { SpotNumber } from "../../components/Legend";
import { Chart, ChartHead, SpotMarks } from "../../components/chart/MeasureChart";
import { scaleSeries, spanOf, worstSpots, type Scaled, type SeriesData } from "../../components/chart/chart";
import { ViewFootprint } from "../../components/ViewFootprint";
import { COPY } from "../../copy/glossary";
import type { Pane } from "../../families/family";
import { dataPath, maskDataPath, useReadings } from "../../families/read";
import { decodeSize } from "./Viewer";
import { fitZoom, drawnSize, type Room } from "./views";
import { useShared } from "./picked";

/** How a picture's size is read: the browser's, or a test's own (the viewer's `decode`). */
export const Decoding = createContext<(src: string) => Promise<{ width: number; height: number }>>(decodeSize);

/** A diagnostic picture's address. */
export function diagnosticPath(run: string, name: string): string {
  return `/api/runs/${encodeURIComponent(run)}/diagnostics/${encodeURIComponent(name)}`;
}

interface Held {
  src: string | null;
  width: number;
  height: number;
  problem: string | null;
}

/** A picture by its address: its blob address and size, or why it couldn't be had. */
export function usePath(client: Client, path: string | null): Held {
  const decode = useContext(Decoding);
  const [held, setHeld] = useState<Held>({ src: null, width: 0, height: 0, problem: null });
  useEffect(() => {
    setHeld({ src: null, width: 0, height: 0, problem: null });
    if (!path) return;
    const controller = new AbortController();
    const lost = (error: unknown) => !controller.signal.aborted && setHeld({ src: null, width: 0, height: 0, problem: COPY.result.lost(error instanceof Error ? error.message : String(error)) });
    client.blobUrl(path, controller.signal).then((src) => decode(src).then((size) => !controller.signal.aborted && setHeld({ src, ...size, problem: null }), lost), lost);
    return () => controller.abort();
  }, [client, path]);
  return held;
}

function Waiting({ problem }: { problem: string | null }) {
  return (
    <p class="viewer__nothing" role={problem ? "alert" : undefined}>
      {problem ?? COPY.result.loading}
    </p>
  );
}

/** A picture at fit in its share of the room, with what is drawn over it. */
function Fitted({ held, room, label, across = 1, children }: { held: Held; room: Room; label: string; across?: number; children?: ComponentChildren }) {
  if (!held.src) return <Waiting problem={held.problem} />;
  const size = drawnSize(held.width, held.height, fitZoom(held.width, held.height, room, across));
  return (
    <figure class={`viewer__figure${size.width > held.width ? " viewer__figure--hard" : ""}`} style={{ width: `${size.width}px`, height: `${size.height}px` }}>
      <img class="viewer__img" src={held.src} alt={label} draggable={false} />
      {children}
    </figure>
  );
}

const pct = (share: number) => `${Math.round(share * 100000) / 1000}%`;

/** A tone ramp's step, as a mask carries it: a series of three channels, lightness, chroma and hue. */
function stepOf(maskData: unknown): SeriesData | null {
  const prescriptions = (maskData as { prescriptions?: Array<{ kind?: string; step?: SeriesData }> } | null)?.prescriptions ?? [];
  return prescriptions.find((one) => one.kind === "tone_ramp")?.step ?? null;
}

/**
 * The series a measure made, each read on its picture's rows; or, of a mask, its tone step,
 * a line a channel. Its rows are the image's the series is on.
 */
export function useSeries(client: Client, ids: string[], mask?: string): { series: Scaled[]; rows: number; problem: string | null } {
  const paths = mask ? [maskDataPath(mask)] : ids.map(dataPath);
  const readings = useReadings(client, paths);
  const read = paths.map((path) => readings[path]);
  const problem = read.find((one): one is Error => one instanceof Error)?.message ?? null;
  if (mask) {
    const step = read[0] && !(read[0] instanceof Error) ? stepOf(read[0]) : null;
    if (!step) return { series: [], rows: 0, problem: problem ?? (read[0] ? COPY.result.bands.noStep : null) };
    const rows = step.on?.height ?? Math.max(0, ...step.rows) + 1;
    const names = COPY.result.bands.channels;
    return { series: Array.from({ length: Math.min(3, step.channels) }, (_, channel) => ({ ...scaleSeries(step, rows, channel), name: names[channel] ?? `${channel}` })), rows, problem };
  }
  const data = read.filter((one): one is SeriesData => !!one && !(one instanceof Error) && (one as SeriesData).type === "series");
  const rows = data[0]?.on.height ?? 0;
  return { series: data.length === ids.length ? data.map((one) => scaleSeries(one, rows)) : [], rows, problem };
}

/** The measure chart beside the picture it measured (07b), the legend's choice of series drawn. */
function ChartPane({ client, run, pane, room }: { client: Client; run: string; pane: Extract<Pane, { kind: "chart" }>; room: Room }) {
  const { series, rows, problem } = useSeries(client, pane.series, pane.mask);
  const held = usePath(client, pane.picture ? artifactPath(pane.picture) : null);
  const on = useShared<boolean[]>(run, "series", []);
  if (series.length === 0 || (pane.picture && !held.src)) return <Waiting problem={problem ?? held.problem} />;
  const shown = series.map((_, index) => on[index] !== false);
  const drawn = series.filter((_, index) => shown[index]);
  const span = spanOf(drawn);
  const spots = worstSpots(drawn);
  const height = Math.max(120, room.height - 28);
  const picture = held.src ? drawnSize(held.width, held.height, Math.min(height / held.height, (room.width * 0.4) / held.width)) : { width: 0, height };
  const width = Math.max(160, Math.min(420, room.width - picture.width - 96));
  return (
    <div class="chart-pane">
      <ChartHead />
      <div class="chart-pane__row" style={{ height: `${picture.height}px` }}>
        <SpotMarks spots={spots} rows={rows} height={picture.height} />
        {held.src ? (
          <figure class="viewer__figure chart-pane__picture" style={{ width: `${picture.width}px`, height: `${picture.height}px` }}>
            <img class="viewer__img" src={held.src} alt={COPY.result.views.picture} draggable={false} />
          </figure>
        ) : null}
        <Chart series={series} on={shown} span={span} spots={spots} width={width} height={picture.height} />
        <span class="chart-pane__rules" aria-hidden="true">
          {spots.map((spot) => (
            <span class="chart-pane__rule" style={{ top: pct((spot.row + 0.5) / Math.max(1, rows)) }} key={spot.number} />
          ))}
        </span>
      </div>
    </div>
  );
}

/** The band on its canvas (D1.7): each row's centre column, its half-width either side, shaded; beside it the half-widths, row for row. */
function BandPane({ client, pane, room }: { client: Client; pane: Extract<Pane, { kind: "band" }>; room: Room }) {
  const readings = useReadings(client, [dataPath(pane.band)]);
  const band = readings[dataPath(pane.band)] as BandData | Error | undefined;
  const held = usePath(client, artifactPath(pane.canvas));
  if (!band || band instanceof Error || !held.src) return <Waiting problem={band instanceof Error ? band.message : held.problem} />;
  const rows = band.half.length;
  const most = Math.max(1, ...band.half);
  const shape = [...band.half.map((half, row) => `${band.column - half},${row}`), ...band.half.map((half, row) => `${band.column + half + 1},${row + 1}`).reverse()].join(" ");
  const widths = band.half.map((half, row) => `${row ? "L" : "M"}${Math.round((half / most) * 1000) / 10} ${row + 0.5}`).join(" ");
  return (
    <div class="band-pane">
      <Fitted held={held} room={{ width: room.width * 0.6, height: room.height }} label={COPY.result.views.canvas}>
        <svg class="viewer__place-shape band-pane__band" viewBox={`0 0 ${held.width} ${held.height}`} preserveAspectRatio="none" aria-hidden="true">
          <polygon points={shape} />
          <line x1={band.column + 0.5} x2={band.column + 0.5} y1="0" y2={rows} />
        </svg>
      </Fitted>
      <svg class="band-pane__widths" viewBox={`0 0 100 ${Math.max(1, rows)}`} preserveAspectRatio="none" role="img" aria-label={COPY.result.bands.widthsChart}>
        <path d={widths} />
      </svg>
    </div>
  );
}

/** A band profile as `GET /api/artifacts/{id}/data` serves it (`play_data::band_json`). */
export interface BandData {
  type: "band_profile";
  column: number;
  thin: number;
  half: number[];
  on: { image: string; width: number; height: number; projection: string };
}

/** Where a part sits on the whole (D1.8, D2.1): its boxes dashed, or a view's look on its panorama. */
function WherePane({ client, pane, room }: { client: Client; pane: Extract<Pane, { kind: "where" }>; room: Room }) {
  const held = usePath(client, artifactPath(pane.picture));
  const crop = usePath(client, pane.part.kind === "crop" ? artifactPath(pane.part.crop) : null);
  const boxes = pane.part.kind === "boxes" ? pane.part.boxes : pane.part.kind === "crop" && crop.src ? [{ left: pane.part.left, top: pane.part.top, right: pane.part.left + crop.width, bottom: pane.part.top + crop.height }] : [];
  return (
    <Fitted held={held} room={room} label={COPY.result.views.where}>
      {pane.part.kind === "look" ? (
        <ViewFootprint look={pane.part} label={COPY.result.geometry.footprint} />
      ) : (
        boxes.map((box, index) => (
          <span class="place-outline viewer__place where-pane__box" data-part={index} style={{ left: pct(box.left / held.width), top: pct(box.top / held.height), width: pct((box.right - box.left) / held.width), height: pct((box.bottom - box.top) / held.height) }} key={index}>
            <span class="place-outline__size">{COPY.form.picture.size(box.right - box.left, box.bottom - box.top)}</span>
          </span>
        ))
      )}
    </Fitted>
  );
}

/** A panorama's seam (D2.2): its last columns, then its first, so its two ends meet in the middle, ticked at the top. */
function SeamStrip({ held, height, label, share = 0.125 }: { held: Held; height: number; label: string; share?: number }) {
  if (!held.src) return <Waiting problem={held.problem} />;
  const scale = height / held.height;
  const whole = held.width * scale;
  const side = Math.max(1, Math.round(whole * share));
  return (
    <figure class="viewer__figure seam-strip" style={{ width: `${side * 2}px`, height: `${Math.round(height)}px` }} aria-label={label}>
      <span class="seam-strip__half">
        <img src={held.src} alt="" draggable={false} style={{ width: `${whole}px`, height: `${height}px`, left: `${side - whole}px` }} />
      </span>
      <span class="seam-strip__half">
        <img src={held.src} alt="" draggable={false} style={{ width: `${whole}px`, height: `${height}px`, left: "0px" }} />
      </span>
      <span class="seam-strip__tick" />
      <span class="viewer__badge">{label}</span>
    </figure>
  );
}

function SeamPane({ client, pane, room }: { client: Client; pane: Extract<Pane, { kind: "seam" }>; room: Room }) {
  const before = usePath(client, artifactPath(pane.before));
  const after = usePath(client, pane.after ? artifactPath(pane.after) : null);
  const height = Math.max(80, room.height - 8);
  return (
    <div class="viewer__side seam-pane">
      <SeamStrip held={before} height={height} label={COPY.result.badge.before} />
      {pane.after ? <SeamStrip held={after} height={height} label={COPY.result.badge.after} /> : null}
    </div>
  );
}

/** A check's places on its picture (06): numbered, in the order the verdict gives them. */
function PlacesPane({ client, pane, room }: { client: Client; pane: Extract<Pane, { kind: "places" }>; room: Room }) {
  const held = usePath(client, artifactPath(pane.picture));
  return (
    <Fitted held={held} room={room} label={COPY.result.checking.checkedView}>
      {pane.places.map((place, index) => {
        const [left, top, right, bottom] = place.box;
        return (
          <span class="check-place" data-place={index + 1} style={{ left: pct(left), top: pct(top), width: pct(right - left), height: pct(bottom - top) }} key={index}>
            <span class="check-place__number">
              <SpotNumber number={index + 1} />
            </span>
          </span>
        );
      })}
    </Fitted>
  );
}

function AttemptPicture({ client, id, label, kept, room }: { client: Client; id: string; label: string; kept: boolean; room: Room }) {
  const held = usePath(client, artifactPath(id));
  return (
    <div class={`attempt-pane__one${kept ? " attempt-pane__one--kept" : ""}`}>
      <Fitted held={held} room={room} label={label} />
      <span class="attempt-pane__label">{label}</span>
    </div>
  );
}

/** A view of a B4b family, at fit in the stage. */
export function PaneBody({ client, run, pane, room }: { client: Client; run: string; pane: Pane; room: Room }) {
  switch (pane.kind) {
    case "picture":
      return <PicturePane client={client} path={artifactPath(pane.of)} room={room} label={pane.label} />;
    case "mask":
      return <PicturePane client={client} path={overlayPath(pane.of, pane.on)} room={room} label={pane.label} />;
    case "diagnostic":
      return <PicturePane client={client} path={diagnosticPath(pane.run, pane.name)} room={room} label={pane.label} />;
    case "chart":
      return <ChartPane client={client} run={run} pane={pane} room={room} />;
    case "band":
      return <BandPane client={client} pane={pane} room={room} />;
    case "where":
      return <WherePane client={client} pane={pane} room={room} />;
    case "seam":
      return <SeamPane client={client} pane={pane} room={room} />;
    case "places":
      return <PlacesPane client={client} pane={pane} room={room} />;
    case "attempts": {
      const each = { width: room.width / pane.pictures.length - 8, height: room.height - 24 };
      return (
        <div class="attempt-pane">
          {pane.pictures.map((one) => (
            <AttemptPicture client={client} id={one.id} label={one.label} kept={one.kept} room={each} key={one.id} />
          ))}
        </div>
      );
    }
  }
}

function PicturePane({ client, path, room, label }: { client: Client; path: string; room: Room; label: string }) {
  return <Fitted held={usePath(client, path)} room={room} label={label} />;
}
