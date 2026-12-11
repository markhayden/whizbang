// Places (plan mU, task B4a; frame D1.3, rules 1, 4 and 5): rect, stroke and line. A place
// changes nothing, so the viewer shows the whole picture, not dimmed, with the place drawn
// on it; the answer says the shape and its size, from the location as the host serves it
// (a box's size, a stroke's or a line's length); there is nothing to save, so the main
// button is Use it.
import type { RunRecordView } from "../../api/resume";
import { COPY } from "../../copy/glossary";
import { outputsOf, pictureOfRecord, type Answer, type Fact } from "../family";

/** A location as `GET /api/artifacts/{id}` serves it (`play_kept::location_json`). */
export type Place =
  | { kind: "box"; left: number; top: number; right: number; bottom: number }
  | { kind: "polygon"; points: Array<[number, number]> }
  | { kind: "stroke"; points: Array<[number, number]>; radius: number }
  | { kind: "line"; points: Array<[number, number]>; width: number }
  | { kind: "other" };

/** A path's length in pixels, point to point, whole. */
export function lengthOf(points: Array<[number, number]>): number {
  let length = 0;
  for (let i = 1; i < points.length; i += 1) length += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  return Math.round(length);
}

/** The box around some points. */
export function boundsOf(points: Array<[number, number]>): { left: number; top: number; right: number; bottom: number } {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

/** A place read from what the host served, or null when it is not one. */
export function placeOf(value: unknown): Place | null {
  if (!value || typeof value !== "object") return null;
  const place = value as Record<string, unknown>;
  const points = Array.isArray(place.points) && place.points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) ? (place.points as Array<[number, number]>) : null;
  const n = (key: string) => (typeof place[key] === "number" && Number.isFinite(place[key]) ? (place[key] as number) : null);
  if (place.kind === "box" && [n("left"), n("top"), n("right"), n("bottom")].every((one) => one !== null)) return { kind: "box", left: n("left")!, top: n("top")!, right: n("right")!, bottom: n("bottom")! };
  if (place.kind === "polygon" && points && points.length > 0) return { kind: "polygon", points };
  if (place.kind === "stroke" && points && points.length > 0 && n("radius") !== null) return { kind: "stroke", points, radius: n("radius")! };
  if (place.kind === "line" && points && points.length > 0 && n("width") !== null) return { kind: "line", points, width: n("width")! };
  return { kind: "other" };
}

export function placesAnswer(record: RunRecordView, place: Place | null): Answer {
  const facts: Fact[] = [];
  let said: string = COPY.result.places.other;
  const words = COPY.result.places;
  if (place?.kind === "box") {
    const [width, height] = [place.right - place.left, place.bottom - place.top];
    said = words.box(width, height);
    facts.push({ label: COPY.result.facts.box, value: words.edges(place.left, place.top, place.right, place.bottom) }, { label: COPY.result.facts.size, value: words.size(width, height) });
  } else if (place?.kind === "polygon") {
    const box = boundsOf(place.points);
    said = words.polygon(place.points.length, box.right - box.left, box.bottom - box.top);
    facts.push({ label: COPY.result.facts.box, value: words.edges(box.left, box.top, box.right, box.bottom) }, { label: COPY.result.facts.size, value: words.size(box.right - box.left, box.bottom - box.top) });
  } else if (place?.kind === "stroke") {
    const length = lengthOf(place.points);
    said = words.stroke(length, place.radius);
    facts.push({ label: COPY.result.facts.length, value: COPY.result.px(length) }, { label: COPY.result.facts.width, value: COPY.result.px(place.radius * 2) });
  } else if (place?.kind === "line") {
    const length = lengthOf(place.points);
    const straight = place.points.every((p) => p[0] === place.points[0]![0]);
    said = straight ? words.column(place.points[0]![0], place.width) : words.line(length, place.width);
    facts.push({ label: COPY.result.facts.length, value: COPY.result.px(length) }, { label: COPY.result.facts.width, value: COPY.result.px(place.width) });
  }
  return {
    family: "places",
    said,
    facts,
    main: { kind: "use-it", label: COPY.useIt.label },
    shows: { before: pictureOfRecord(record), after: null, mask: null, maskBefore: null, kind: "place" },
    faint: [],
    found: [],
    missing: [],
    key: ["place"],
    tool: record.action ?? "",
  };
}

/** The location a places run made, which the page reads to draw it. */
export function locationOf(record: RunRecordView): string | null {
  return outputsOf(record, "location")[0]?.id ?? null;
}
