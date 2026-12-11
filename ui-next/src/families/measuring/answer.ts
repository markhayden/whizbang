// Measuring (plan mU, task B4b; frames 07b and D1.6, D1.6's rules): measure, edge_similarity,
// change_map, details, inspect and align. The badge is MEASURED, never a verdict; every
// picture it was given is a view, in order (P-H), and every picture it made, each by its
// name (O1-30); a series is the 07b chart beside the picture it measured; the evidence
// picture its tool kept is a view with its key (O1-24), and edge_similarity's two edge maps
// beside it; the measurements are facts by their glossary names (O1-80); and the tool's known
// blind spot is said with them (O1-18). There is no Swipe: a map is not a picture to compare
// with (O1-16). Every number is the record's measurements, or the series' data.
import type { RunRecordView } from "../../api/resume";
import { figure, type WorstSpot } from "../../components/chart/chart";
import { COPY, MEASURE_NAMES } from "../../copy/glossary";
import { inputsOf, measured, outputPanes, outputsOf, type Answer, type Fact, type Main, type Pane } from "../family";

/** A measurement's name as the page says it. */
export function measureName(name: string): string {
  return MEASURE_NAMES[name] ?? name.replace(/_/g, " ");
}

/** A measurement's value with its unit in words: a ratio as a number, a share as a share. */
export function measureValue(value: number, unit: string): string {
  const said = figure(value);
  if (!unit || unit === "ratio") return said;
  return `${said} ${unit}`;
}

/** edge_similarity's two edge maps, kept as diagnostics beside its evidence (task B0f). */
const EDGE_MAPS = [
  ["edge_similarity-frame-edges.png", "frameEdges"],
  ["edge_similarity-against-edges.png", "againstEdges"],
] as const;

/** What the page has read for a measure: the worst spots of its series, once drawn. */
export interface MeasureRead {
  spots?: WorstSpot[];
}

export function measuringAnswer(record: RunRecordView, read: MeasureRead = {}): Answer {
  const action = record.action ?? "";
  const words = COPY.result.measuring;
  const views: Pane[] = [];
  const series = outputsOf(record, "series").map((one) => one.id);
  const images = inputsOf(record, "image");
  const measuredPicture = (images.find((one) => one.port === "after") ?? images.find((one) => one.port === "image") ?? images[0])?.id ?? null;
  if (series.length > 0) views.push({ id: "measured", label: words.measuredView, kind: "chart", picture: measuredPicture, series });
  views.push(...outputPanes(record));
  const evidence = (record as { evidence?: { name: string; key: string } | null }).evidence;
  if (evidence) views.push({ id: "evidence", label: words.evidenceView, kind: "diagnostic", run: record.run, name: evidence.name, legend: evidence.key });
  const kept = new Set(((record as { diagnostics?: Array<{ name: string }> }).diagnostics ?? []).map((one) => one.name));
  for (const [name, label] of EDGE_MAPS) if (kept.has(name)) views.push({ id: name, label: words[label], kind: "diagnostic", run: record.run, name });
  // Every picture it was given, in order, after what it made: none is "Before" by place alone (O1-03).
  for (const input of images) views.push({ id: `in-${input.port}-${views.length}`, label: COPY.result.portLabel(input.port), kind: "picture", of: input.id });
  for (const input of inputsOf(record, "mask")) views.push({ id: `mask-${views.length}`, label: COPY.result.portLabel(input.port), kind: "mask", of: input.id, on: input.on ?? null, legend: COPY.result.outputs.maskKey });

  // A share of the picture is said as one (the design's "Changed · 0.65% of the picture").
  const facts: Fact[] = (record.measurements ?? []).map((one) => (one.name === "changed_fraction" ? { label: COPY.result.facts.changed, value: COPY.result.share(one.value) } : { label: measureName(one.name), value: measureValue(one.value, one.unit) }));
  const blind = (words.blind as Record<string, string>)[action];
  if (blind) facts.push({ label: COPY.evidence.blindSpot, value: blind });

  let said: string = words.measuredOnly(facts.length);
  const changed = measured(record, "changed_fraction");
  const similar = measured(record, "edge_similarity");
  if (action === "change_map" && changed !== null) said = words.changed(COPY.result.share(changed));
  else if (action === "edge_similarity" && similar !== null) said = words.edges(figure(similar));
  else if (series.length > 0) said = read.spots === undefined ? words.series(series.length) : read.spots.length === 0 ? words.noSpot(series.length) : words.worst(series.length, measureName(read.spots[0]!.series), figure(read.spots[0]!.times), read.spots[0]!.row);

  const map = outputsOf(record, "image")[0];
  const main: Main | null = map ? { kind: "save-picture", label: action === "change_map" ? words.saveMap : COPY.result.save.picture, of: map.id } : null;
  return {
    family: "measuring",
    said,
    facts,
    main,
    shows: { before: null, after: null, mask: null, maskBefore: null, kind: "other" },
    faint: [],
    found: [],
    missing: [],
    key: [],
    tool: action,
    views,
    badge: "measured",
  };
}
