// Finding things (plan mU, task B4a; frames D1.4 and D1.4b, the family's rules): segment and
// labels. Each thing found is its own mask in the mask view; segment numbers them best
// first, labels names them by class. The list is the legend: a row shows its one mask, the
// others faint. How sure stays beside each, a weak one said in brass, and a class asked for
// and not found, or not known to the labeller with the closest it knows (task B0f), is
// listed, never dropped. The answer counts what was found, then names what is weak or
// missing. The main button is Pick what to keep for segment, Save <class> mask for labels.
import type { OpenDraft, RunRecordView } from "../../api/resume";
import type { Task } from "../../api/types";
import { COPY, shareText } from "../../copy/glossary";
import { argument, outputsOf, pictureOfRecord, type Answer, type Fact, type Found, type Missing } from "../family";

/** Below this, how sure a labeller was is said in brass: too little to trust. */
export const WEAK = 0.5;

/**
 * Pick what to keep: select's draft, given every mask segment found, as Use it's drafts are
 * kept (`select` is a tool, so the record's Send to, which lists tasks, has none). Null when
 * nothing was found or this build has no select.
 */
export function selectDraft(record: RunRecordView, tasks: Task[]): OpenDraft | null {
  const masks = outputsOf(record, "mask").map((one) => one.id);
  const select = tasks.find((one) => one.name === "select");
  if (record.action !== "segment" || masks.length === 0 || !select) return null;
  return { task: "select", kit: select.kit ?? null, title: select.title ?? select.name, values: { mask: masks }, from: ["mask"], line: COPY.result.finding.pickLine(masks.length) };
}

function segmentAnswer(record: RunRecordView): Answer {
  const masks = outputsOf(record, "mask");
  const kind = argument(record, "kind");
  const query = String(argument(record, "query") ?? "");
  const words = COPY.result.finding;
  const said = kind === "point" || kind === "box" ? words.foundPoint(masks.length) : words.found(masks.length, query);
  const found: Found[] = masks.map((mask, index) => ({ mask: mask.id, number: index + 1, name: kind === "point" || kind === "box" ? words.thing : query, figures: typeof mask.share === "number" ? shareText(mask.share) : "" }));
  const facts: Fact[] = [{ label: COPY.result.facts.found, value: String(masks.length) }];
  return {
    family: "finding",
    said,
    facts,
    main: masks.length > 0 ? { kind: "pick", label: COPY.result.pick } : null,
    shows: { before: masks[0]?.on ?? pictureOfRecord(record), after: null, mask: masks[0]?.id ?? null, maskBefore: null, kind: "found" },
    faint: [],
    found,
    missing: [],
    key: ["numbered"],
    tool: "segment",
  };
}

function labelsAnswer(record: RunRecordView): Answer {
  const masks = outputsOf(record, "mask");
  const labels = record.labels ?? { known: [], unknown: [], unknown_left_out: 0 };
  const words = COPY.result.finding;
  // One mask for each class some pixel has, in the order the classes are named.
  const known = labels.known.filter((one) => one.pixels > 0);
  const found: Found[] = masks.map((mask, index) => {
    const one = known[index];
    const score = typeof one?.score === "number" ? one.score : null;
    const weak = score !== null && score < WEAK;
    const figures = [score !== null ? words.sure(score) : null, weak && one ? COPY.result.px(one.pixels) : typeof mask.share === "number" ? shareText(mask.share) : null, weak ? COPY.result.weak : null].filter(Boolean).join(" · ");
    return { mask: mask.id, number: index + 1, name: one?.name ?? mask.port, figures, ...(weak ? { weak } : {}) };
  });
  // The record says what was asked: each class it knows, found or with no pixel, and each name
  // it does not know (those its report left out counted); the call's own text is not read.
  const notFound = labels.known.filter((one) => one.pixels === 0).map((one) => one.name);
  const asked = labels.known.length + labels.unknown.length + labels.unknown_left_out;
  const missing: Missing[] = [...notFound.map((name) => ({ name, said: words.notFoundRow })), ...labels.unknown.map((one) => ({ name: one.name, said: one.closest.length > 0 ? `${words.notKnownRow} · ${one.closest.join(", ")}` : words.notKnownRow }))];
  const parts = [words.labels(found.length, asked)];
  if (notFound.length > 0) parts.push(words.missing(notFound.join(", ")));
  if (labels.unknown.length > 0) parts.push(words.unknown(labels.unknown.map((one) => (one.closest.length > 0 ? words.closest(one.name, one.closest.join(", ")) : one.name)).join("; ") + (labels.unknown_left_out > 0 ? `, ${words.more(labels.unknown_left_out)}` : "")));
  const facts: Fact[] = [{ label: COPY.result.facts.found, value: `${found.length} of ${asked} classes` }];
  if (notFound.length > 0) facts.push({ label: COPY.result.facts.notFound, value: notFound.join(" · "), weak: true });
  if (labels.unknown.length > 0) facts.push({ label: COPY.result.facts.notKnown, value: labels.unknown.map((one) => one.name).join(" · "), weak: true });
  return {
    family: "finding",
    said: parts.join(" "),
    facts,
    main: found[0] ? { kind: "save-mask", label: COPY.result.save.classMask(found[0].name), of: found[0].mask } : null,
    shows: { before: masks[0]?.on ?? pictureOfRecord(record), after: null, mask: masks[0]?.id ?? null, maskBefore: null, kind: "found" },
    faint: [],
    found,
    missing,
    key: ["showing"],
    tool: "labels",
  };
}

export function findingAnswer(record: RunRecordView): Answer {
  return record.action === "labels" ? labelsAnswer(record) : segmentAnswer(record);
}
