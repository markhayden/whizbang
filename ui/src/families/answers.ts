// A result's answer by its family (plan mU, task B4a): Places, Making masks, Shaping masks,
// Finding things and Painting each make their own; an edit task's viewer shows the picture
// it made over the one it was given, with its box and its painted area, and its answer is
// the run page's (task B3); any other family's viewer shows what the run gave and made, and
// its answer is task B4b's: Measuring, Seam bands, Geometry and views, Checking, and the loop.
import type { RunRecordView } from "../api/resume";
import { COPY } from "../copy/glossary";
import { familyOf, inputsOf, outputsOf, pictureOfRecord, type Answer } from "./family";
import { bandsAnswer, type BandRead } from "./bands/answer";
import { checkingAnswer } from "./checking/answer";
import { loopAnswer } from "./edit/attempts";
import { seamAnswer } from "./edit/seam";
import { findingAnswer } from "./finding/answer";
import { geometryAnswer, type GeometryRead } from "./geometry/answer";
import { measuringAnswer, type MeasureRead } from "./measuring/answer";
import { masksAnswer } from "./masks/answer";
import { paintingAnswer } from "./painting/answer";
import { placesAnswer, type Place } from "./places/answer";

/** What the page has read beside the record: a place's location. */
export interface Read extends MeasureRead, BandRead, GeometryRead {
  place?: Place | null;
}

export function answerOf(record: RunRecordView, read: Read = {}): Answer | null {
  const family = familyOf(record.action);
  switch (family) {
    case "places":
      return placesAnswer(record, read.place ?? null);
    case "making":
    case "shaping":
      return masksAnswer(record, family);
    case "finding":
      return findingAnswer(record);
    case "painting":
      return paintingAnswer(record);
    case "measuring":
      return measuringAnswer(record, read);
    case "bands":
      return bandsAnswer(record, read);
    case "geometry":
      return geometryAnswer(record, read);
    case "checking":
      return checkingAnswer(record);
    case "edit":
      return loopAnswer(record) ?? (record.action === "seam" ? seamAnswer(record) : null);
    default:
      return null;
  }
}

/** What the viewer shows of a run no family above answers for: its picture, what it made, a mask. */
export function plainShows(record: RunRecordView): Answer["shows"] & { key: Answer["key"] } {
  const after = outputsOf(record, "image")[0]?.id ?? null;
  const mask = outputsOf(record, "mask")[0]?.id ?? inputsOf(record, "mask")[0]?.id ?? null;
  const box = inputsOf(record, "location").length > 0 || outputsOf(record, "location").length > 0;
  return { before: pictureOfRecord(record), after, mask, maskBefore: null, kind: "picture", key: [...(box ? (["box"] as const) : []), ...(mask ? (["painted"] as const) : [])] };
}

/** The main button of an edit task: Save picture, once it made one. */
export function editMain(record: RunRecordView): Answer["main"] {
  const made = outputsOf(record, "image")[0];
  return made && familyOf(record.action) === "edit" ? { kind: "save-picture", label: COPY.result.save.picture, of: made.id } : null;
}
