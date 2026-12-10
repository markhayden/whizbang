// Seam bands (plan mU, task B4b; frame D1.7 and its rules): fan, profile and ramp. fan
// measures widths (MEASURED); profile and ramp make a mask (DONE). The band is drawn on its
// canvas with its half-widths beside it, from the band profile's data (H1); profile's mask is
// in the mask view; ramp's tone step is a chart of its own, from the step its mask carries
// (mask-data), never a picture, since nothing is painted until apply (O1-57). The answers
// give the band in pixels and where it changes, from the band profile's rows.
import type { RunRecordView } from "../../api/resume";
import { figure } from "../../components/chart/chart";
import { COPY } from "../../copy/glossary";
import { inputsOf, outputsOf, type Answer, type Fact, type Pane } from "../family";

/** A band profile's rows as the data route gives them: the centre column, the least half-width, one half-width a row. */
export interface Band {
  id: string;
  column: number;
  thin: number;
  half: number[];
  on: { image: string; width: number; height: number };
}

/** A tone ramp as a mask carries it (`mask-data`'s prescriptions). */
export interface ToneRamp {
  kind: "tone_ramp";
  version: string;
  share: number;
  step: { name: string; unit: string; channels: number; rows: number[]; values: Array<Array<number | null>> };
}

/** What a band says in numbers: its widest and thinnest rows, in whole pixels across, and how many rows were widened. */
export function bandFigures(band: Band): { widest: number; widestRow: number; thinnest: number; widened: number; rows: number } {
  let widest = -1;
  let widestRow = 0;
  let thinnest = Infinity;
  let widened = 0;
  band.half.forEach((half, row) => {
    if (half > widest) [widest, widestRow] = [half, row];
    thinnest = Math.min(thinnest, half);
    if (half > band.thin) widened += 1;
  });
  // A half-width is fractional; the band across is twice it, in whole pixels.
  return { widest: Math.round(Math.max(0, widest) * 2), widestRow, thinnest: Math.round((Number.isFinite(thinnest) ? thinnest : 0) * 2), widened, rows: band.half.length };
}

/** The ramp's tone step at the line: the typical step in its first channel (the median), with the share each side moves. */
export function rampFigures(ramp: ToneRamp): { step: number; share: number } {
  const steps = ramp.step.values.map((row) => row[0]).filter((one): one is number => typeof one === "number" && Number.isFinite(one)).sort((a, b) => a - b);
  return { step: steps.length ? steps[Math.floor((steps.length - 1) / 2)]! : 0, share: ramp.share };
}

/** What the page has read for a band result: the band profile, and a ramp's prescription. */
export interface BandRead {
  band?: Band | null;
  ramp?: ToneRamp | null;
}

export function bandsAnswer(record: RunRecordView, read: BandRead = {}): Answer {
  const action = record.action ?? "";
  const words = COPY.result.bands;
  // The canvas the band is on: the picture it was given, or the one its mask lies on; profile
  // is given only the band, so its band is drawn over its own mask.
  const canvas = inputsOf(record, "image")[0]?.id ?? null;
  const madeBand = outputsOf(record, "band_profile")[0]?.id ?? null;
  const givenBand = inputsOf(record, "band_profile")[0]?.id ?? null;
  const mask = outputsOf(record, "mask")[0] ?? null;
  const picture = canvas ?? mask?.on ?? mask?.id ?? null;
  const band = madeBand ?? givenBand ?? read.band?.id ?? null;
  const views: Pane[] = [];
  if (band && picture) views.push({ id: "band", label: words.bandView, kind: "band", canvas: picture, band, mask: mask?.id ?? null, legend: words.bandKey });
  if (picture) views.push({ id: "canvas", label: COPY.result.views.canvas, kind: "picture", of: picture });
  if (action === "ramp" && mask) views.unshift({ id: "tone", label: words.toneView, kind: "chart", picture, series: [], mask: mask.id, legend: words.toneKey });
  const facts: Fact[] = [];
  let said: string = action === "ramp" ? words.ramped : words.banded;
  if (read.band) {
    const f = bandFigures(read.band);
    facts.push({ label: words.widest, value: words.at(COPY.result.px(f.widest), f.widestRow) }, { label: words.thinnest, value: COPY.result.px(f.thinnest) }, { label: words.widened, value: words.rows(f.widened, f.rows) });
    if (action === "fan") said = words.fan(f.widened, f.rows, f.thinnest);
    if (action === "profile") said = words.profile(f.thinnest, f.widest, f.widestRow);
  }
  if (action === "ramp" && read.ramp) {
    const r = rampFigures(read.ramp);
    said = words.ramp(figure(r.step), figure(r.share * 100));
    facts.unshift({ label: words.step, value: `${figure(r.step)} ${read.ramp.step.unit}`.trim() }, { label: words.share, value: `${figure(r.share * 100)}%` });
  }
  return {
    family: "bands",
    said,
    facts,
    main: mask ? { kind: "save-mask", label: COPY.result.save.mask, of: mask.id } : null,
    shows: mask && action === "profile" ? { before: canvas ?? mask.on ?? null, after: null, mask: mask.id, maskBefore: null, kind: "mask" } : { before: null, after: null, mask: null, maskBefore: null, kind: "other" },
    faint: [],
    found: [],
    missing: [],
    key: mask && action === "profile" ? ["mask"] : [],
    tool: action,
    views,
    ...(views[0] ? { opens: views[0].id } : {}),
    ...(action === "fan" ? { badge: "measured" as const } : {}),
  };
}
