// The loop's result (plan mU, task B4b; frames D2.3 and D2.4, D1.10's rules): Remove and check.
// Its badge is its verdict's, or NOT CHECKED when no attempt was checked; its sentence says
// what it removed and how the check came out, and why it was not checked, once; its facts
// say the share repainted, whether it was checked, and how many of the attempts asked ran,
// with why they ended; the right panel lists each attempt with its verdict, what it changed
// and what it cost, and those not run. Every number is the record's: its attempts (each
// with its verdict, its painted share and its cost), its verdict, and the attempts it was
// asked, as its resolved argument says.
import type { RunRecordView } from "../../api/resume";
import type { AttemptLine } from "../../components/AttemptsPanel";
import { COPY, shareText } from "../../copy/glossary";
import { amount } from "../../shell/money";
import { argument, numberArgument, outputPanes, pictureOfRecord, type Answer, type Fact, type Pane } from "../family";
import { verdictBadge } from "../checking/answer";

/** A loop's attempts as the record route gives them (`play_result::attempts_json`). */
export interface AttemptsView {
  list: Array<{ attempt: number; verdict: string | null; unchecked: string | null; changed: string | null; painted_share?: number | null; fill_failed?: boolean; cost: number; picture: string | null }>;
  kept: number;
  ended: string;
  reason?: string | null;
}

export function attemptsOf(record: RunRecordView): AttemptsView | null {
  const attempts = (record as { attempts?: AttemptsView | null }).attempts;
  return attempts && Array.isArray(attempts.list) ? attempts : null;
}

/** Why the attempts ended, in words, by the record's word; the record's own sentence for one this page does not know. */
export function endedWords(attempts: AttemptsView): string {
  const words = COPY.result.loop.ended as Record<string, string>;
  return (attempts.reason && words[attempts.reason]) || attempts.ended;
}

/** Whether no attempt was checked: the loop's badge is then NOT CHECKED, whatever it made. */
export function notChecked(record: RunRecordView, attempts: AttemptsView): boolean {
  return !record.verdict && attempts.list.length > 0 && attempts.list.every((one) => one.verdict === null);
}

const TONE = { pass: "pass", unsure: "unsure", fail: "lacquer" } as const;

/** The right panel's attempts: each that ran, then those that didn't, then (unchecked) the judge not used. */
export function attemptLines(record: RunRecordView, attempts: AttemptsView): AttemptLine[] {
  const words = COPY.result.loop;
  const lines: AttemptLine[] = attempts.list.map((one) => {
    const verdict = one.verdict === "pass" ? words.held : one.verdict === "fail" ? words.failed : one.verdict === "unsure" ? words.notSure : words.unchecked;
    const said = [verdict, one.changed, one.fill_failed ? words.fillFailed : typeof one.painted_share === "number" ? words.repainted(shareText(one.painted_share)) : null, one.cost > 0 ? amount(one.cost) : COPY.run.free].filter(Boolean).join(" · ");
    return { title: one.attempt === attempts.kept ? words.kept(one.attempt) : words.attempt(one.attempt), said, tone: one.verdict ? TONE[one.verdict as keyof typeof TONE] ?? "muted" : "muted" };
  });
  const asked = numberArgument(record, "attempts");
  const ran = attempts.list.length;
  if (asked !== null && asked > ran) lines.push({ title: words.notRun(ran + 1, asked), said: words.notRunWhy(endedWords(attempts)), tone: "muted" });
  else if (ran > 0) lines.push({ title: words.why, said: endedWords(attempts), tone: "muted" });
  return lines;
}

export function loopAnswer(record: RunRecordView): Answer | null {
  const attempts = attemptsOf(record);
  if (!attempts) return null;
  const words = COPY.result.loop;
  const prompt = argument(record, "prompt");
  const what = typeof prompt === "string" && prompt.trim() ? prompt.trim() : words.it;
  const unchecked = notChecked(record, attempts);
  const kept = attempts.list.find((one) => one.attempt === attempts.kept) ?? attempts.list.at(-1) ?? null;
  const badge = unchecked ? "not-checked" : verdictBadge(record.verdict?.word);
  const asked = numberArgument(record, "attempts");
  const ran = attempts.list.length;
  const why = attempts.list.find((one) => one.unchecked)?.unchecked ?? attempts.ended;
  const said = unchecked
    ? words.saidUnchecked(what, why, asked !== null && asked > ran ? words.restNotRun(ran + 1, asked) : "")
    : badge === "held"
      ? words.saidHeld(what)
      : badge === "failed"
        ? words.saidFailed(what)
        : words.saidNotSure(what);
  const facts: Fact[] = [];
  if (kept && typeof kept.painted_share === "number") facts.push({ label: COPY.result.facts.changed, value: COPY.result.share(kept.painted_share) });
  facts.push({ label: words.checked, value: unchecked ? words.no : `${words.yes} · ${badge === "held" ? words.held : badge === "failed" ? words.failed : words.notSure}`, ...(unchecked ? { weak: true } : {}) });
  const reasonShort = attempts.reason === "passed" || attempts.reason === "nothing_says_it_remains" ? words.enough : asked !== null && asked > ran ? words.restShort : words.stopped;
  facts.push({ label: words.attempts, value: `${asked !== null ? COPY.attempts.of(ran, asked) : String(ran)} · ${reasonShort}` });
  const judge = argument(record, "judge");
  if (unchecked && typeof judge === "string" && judge) facts.push({ label: COPY.result.facts.judge, value: words.notUsed(judge), weak: true });
  const before = pictureOfRecord(record);
  const after = kept?.picture ?? null;
  const pictures = attempts.list.filter((one) => one.picture).map((one) => ({ id: one.picture!, label: one.attempt === attempts.kept ? words.kept(one.attempt) : words.attempt(one.attempt), kept: one.attempt === attempts.kept }));
  const views: Pane[] = [...(pictures.length > 0 && attempts.list.length > 1 ? [{ id: "attempts", label: words.attemptsView, kind: "attempts" as const, pictures }] : []), ...outputPanes(record, [after])];
  return {
    family: "edit",
    said,
    facts,
    main: unchecked ? null : { kind: "use-it", label: COPY.useIt.label },
    shows: { before, after, mask: null, maskBefore: null, kind: "picture" },
    faint: [],
    found: [],
    missing: [],
    key: [],
    tool: "edit",
    views,
    ...(badge ? { badge } : {}),
  };
}
