// Checking (plan mU, task B4b; frames 06 and 06b, D1.9's rules): check and its five use
// cases. The badge is the verdict's own (held, not sure, failed), the sentence says the
// verdict and the first thing that was not held, the right panel lists what was checked with
// how sure the judge was, and the picture checked carries its numbered places. Every word
// and place is the record's verdict: its reasons, each `<question>: <disposition>
// (<confidence>): <words>` as the check writes them (`use_case::submission`), and its places.
// A use case's pictures are in its job's order (candidate, then source, then references),
// which the task form's roles of each use case give. A reason in
// any other shape is shown whole, as text. A per-subject comparison among its measurements
// is marked EXPERIMENTAL.
import type { RunRecordView } from "../../api/resume";
import type { Finding } from "../../components/Findings";
import { COPY } from "../../copy/glossary";
import { isUseCase, ROLES } from "../../pages/task/checking";
import { argument, inputsOf, type Answer, type Fact, type Pane } from "../family";

/** A verdict as the record route gives it (`play_result::record_json`). */
export interface VerdictView {
  word: string;
  why: string;
  reasons: string[];
  places?: Array<{ image: string; box?: [number, number, number, number] | null; polygon?: Array<[number, number]> | null }>;
}

/** One reason read: its question's id, and how the judge answered it. */
export interface Checked extends Finding {
  id: string | null;
}

const LINE = /^(\S+): (violation|held|allowed_change|hidden|cant_tell|observed) \((confident|tentative)\): ([\s\S]*)$/;

/** A reason as the right panel lists it; one in another shape is said whole, not sure. */
export function checkedOf(reason: string): Checked {
  const read = LINE.exec(reason);
  if (!read) return { id: null, verdict: "not-sure", sure: "fairly", said: reason };
  const [, id, disposition, confidence, words] = read as unknown as [string, string, string, string, string];
  return { id, verdict: markOf(disposition, confidence), sure: confidence === "confident" ? "sure" : "fairly", said: words };
}

/**
 * The mark of one answer, by the engine's own rows (`use_case::row`): a confident violation
 * fails; a tentative one, can't tell, hidden, and a tentative held or allowed change are
 * unsure; anything else is held. The page does not know whether the question matters or a
 * hidden thing is allowed, so it marks as for one that matters: it never shows held where
 * the engine may have been unsure.
 */
export function markOf(disposition: string, confidence: string): Checked["verdict"] {
  if (disposition === "violation") return confidence === "confident" ? "failed" : "not-sure";
  if (disposition === "cant_tell" || disposition === "hidden") return "not-sure";
  if ((disposition === "held" || disposition === "allowed_change") && confidence !== "confident") return "not-sure";
  return "held";
}

/** The badge of a verdict's word. */
export function verdictBadge(word: string | undefined): "held" | "failed" | "not-sure" | null {
  return word === "pass" ? "held" : word === "fail" ? "failed" : word === "unsure" ? "not-sure" : null;
}

/** The sentence of a verdict: the word first, then what was not held, so it never reads backwards (O1-88). */
export function verdictSaid(verdict: VerdictView, checked: Checked[]): string {
  const badge = verdictBadge(verdict.word);
  const first = checked.find((one) => one.verdict === (badge === "failed" ? "failed" : "not-sure"));
  if (badge === "held") return COPY.result.checking.held(checked.length);
  if (badge === "failed") return COPY.result.checking.failed(first?.said ?? verdict.why);
  return COPY.result.checking.notSure(first?.said ?? verdict.why);
}

/** The places of a verdict on one picture, as boxes in fractions of it (a polygon by the box around it). */
export function placesOn(verdict: VerdictView, picture: string): Array<{ box: [number, number, number, number] }> {
  return (verdict.places ?? []).flatMap((place) => {
    if (place.image !== picture) return [];
    if (place.box && place.box.length === 4 && place.box.every(Number.isFinite)) return [{ box: place.box }];
    const points = place.polygon ?? [];
    if (points.length === 0) return [];
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    return [{ box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as [number, number, number, number] }];
  });
}

/** The picture a check looked at: its candidate, else its first picture. */
function candidateOf(record: RunRecordView): string | null {
  const images = inputsOf(record, "image");
  return (images.find((one) => one.port === "candidate") ?? images.find((one) => one.port === "image") ?? images[0])?.id ?? null;
}

/** A check's picture by its role: a use case's are in its job's order, candidate first. */
function roleLabel(record: RunRecordView, port: string, at: number): string {
  const action = record.action ?? "";
  if (port !== "images" || !isUseCase(action)) return COPY.result.portLabel(port);
  if (at === 0) return COPY.result.portLabel("candidate");
  if (at === 1 && ROLES[action].source) return COPY.result.portLabel("source");
  return COPY.result.portLabel("references");
}

export function checkingAnswer(record: RunRecordView): Answer {
  const verdict = (record.verdict ?? null) as VerdictView | null;
  const checked = (verdict?.reasons ?? []).map(checkedOf);
  const candidate = candidateOf(record);
  const views: Pane[] = [];
  // Every picture it was given, in order (P-H); the one checked with its places.
  inputsOf(record, "image").forEach((input, at) => {
    if (input.id === candidate && verdict) views.push({ id: `checked-${at}`, label: COPY.result.checking.checkedView, kind: "places", picture: input.id, places: placesOn(verdict, input.id), legend: COPY.result.checking.legend });
    else views.push({ id: `in-${at}`, label: roleLabel(record, input.port, at), kind: "picture", of: input.id });
  });
  const first = views.findIndex((one) => one.kind === "places");
  if (first > 0) views.unshift(...views.splice(first, 1));
  const facts: Fact[] = [];
  const judge = argument(record, "judge");
  if (typeof judge === "string" && judge) facts.push({ label: COPY.result.facts.judge, value: judge });
  const subject = (record.measurements ?? []).find((one) => one.name === "one_minus_iou");
  if (subject) facts.push({ label: COPY.result.checking.perSubject, value: `${subject.value.toFixed(2)} · ${COPY.marks.experimental}` });
  return {
    family: "checking",
    said: verdict ? verdictSaid(verdict, checked) : COPY.result.checking.none,
    facts,
    main: { kind: "use-it", label: COPY.useIt.label },
    shows: { before: null, after: null, mask: null, maskBefore: null, kind: "other" },
    faint: [],
    found: [],
    missing: [],
    key: [],
    tool: record.action ?? "",
    views,
    ...(verdictBadge(verdict?.word) ? { badge: verdictBadge(verdict?.word)! } : {}),
  };
}

/** What the right panel lists of a check: each question answered. */
export function checkedOfRecord(record: RunRecordView): Checked[] {
  return ((record.verdict as VerdictView | null | undefined)?.reasons ?? []).map(checkedOf);
}
