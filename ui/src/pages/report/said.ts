// What the report's head says of a run (plan mU, task B7; frame D3.4), from its record: the
// line over the title (the run, when it started, how long it took, what it cost), the one
// sentence of how it came out, its measurements in words, and the download names. Pure, so it
// is tested alone (report.test.tsx).
import type { RunRecordView } from "../../api/resume";
import { COPY, MEASURE_NAMES } from "../../copy/glossary";
import { elapsed } from "../../format";
import { amount } from "../../shell/money";
import { endBadge } from "../run/steps";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A moment as the report's head writes it: "8 Dec 2026, 00:53", in the page's time zone. */
export function momentOf(ms: number): string {
  const at = new Date(ms);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()}, ${two(at.getHours())}:${two(at.getMinutes())}`;
}

/** What it cost, or that it was free. */
export function costOf(record: Pick<RunRecordView, "cost">): string {
  const total = record.cost?.total ?? 0;
  return total > 0 ? amount(total) : COPY.run.free;
}

/** The line over the title. */
export function eyebrowOf(record: RunRecordView): string {
  const took = record.start_ms && record.end_ms ? elapsed(record.end_ms - record.start_ms) : "";
  return COPY.report.eyebrow(record.run, record.start_ms ? momentOf(record.start_ms) : "", took, costOf(record));
}

/** How the run came out, in one sentence. */
export function saidOf(record: RunRecordView): string {
  const badge = endBadge(record.outcome, record.verdict?.word);
  if (badge === "held") return COPY.run.said.held;
  if (badge === "failed") return COPY.run.said.failed;
  if (badge === "not-sure") return COPY.run.said.notSure;
  if (badge === "cancelled") return COPY.run.said.cancelled;
  if (badge === "error") return COPY.run.said.errorRun;
  const made = record.outputs.filter((one) => !one.port.startsWith("until_"));
  const types = [...new Set(made.map((one) => one.type))];
  const words =
    made.length === 0
      ? COPY.run.makes.none
      : types.every((type) => type === "image" || type === "mask")
        ? types.map((type) => (type === "image" ? COPY.run.makes.picture : COPY.run.makes.mask)).join(" and ")
        : COPY.run.makes.other(made.length);
  return COPY.run.said.done(words);
}

/** A measurement in words: its name as the page says it, and its value with its unit. */
export function measuredOf(one: { name: string; value: number; unit: string }): { name: string; value: string } {
  const value = Number.isInteger(one.value) ? String(one.value) : one.value.toFixed(Math.abs(one.value) < 1 ? 3 : 2);
  return { name: MEASURE_NAMES[one.name] ?? one.name.replace(/_/g, " "), value: one.unit ? `${value} ${one.unit}` : value };
}

/** A download's name: letters, digits and `-` of the task's name, then the run's id. */
export function fileName(task: string | null, run: string, extension: string): string {
  const plain = (task ?? "run").replace(/[^A-Za-z0-9]/g, "-").slice(0, 64) || "run";
  return `${plain}-${run}.${extension}`;
}
