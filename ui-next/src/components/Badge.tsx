// A status badge (C1.0, 1 · Status badges): one colour per meaning, and verdict colours only
// from checks. The words are the glossary's badge words and marks; a running badge may say
// how far it is.
import { BADGES, COPY } from "../copy/glossary";
import { percent } from "../format";

export type BadgeKind =
  | "done"
  | "measured"
  | "held"
  | "not-sure"
  | "failed"
  | "not-checked"
  | "running"
  | "error"
  | "stopped"
  | "cancelled"
  | "draft"
  | "unverified"
  | "experimental"
  | "approved"
  | "key-works"
  | "not-approved"
  | "no-key";

type Badge = (typeof BADGES)[number];
const WORDS: Record<BadgeKind, string> = {
  done: "DONE" satisfies Badge,
  measured: "MEASURED" satisfies Badge,
  held: "HELD" satisfies Badge,
  "not-sure": "NOT SURE" satisfies Badge,
  failed: "FAILED" satisfies Badge,
  "not-checked": "NOT CHECKED" satisfies Badge,
  running: "RUNNING" satisfies Badge,
  error: "ERROR" satisfies Badge,
  stopped: "STOPPED BEFORE SENDING" satisfies Badge,
  cancelled: "CANCELLED" satisfies Badge,
  draft: COPY.marks.draft,
  unverified: COPY.marks.unverified,
  experimental: COPY.marks.experimental,
  approved: COPY.marks.approved,
  "key-works": COPY.marks.keyWorks,
  "not-approved": COPY.marks.notApproved,
  "no-key": COPY.marks.noKey,
};

/** The badge's words: its kind's, then how far a running one is, or a detail, in capitals. */
export function badgeWords(kind: BadgeKind, progress?: number, detail?: string): string {
  const words = WORDS[kind];
  if (kind === "running" && progress !== undefined) return `${words} · ${percent(progress)}%`;
  return detail ? `${words} · ${detail.toUpperCase()}` : words;
}

export function Badge({ kind, progress, detail }: { kind: BadgeKind; progress?: number; detail?: string }) {
  return <span class={`badge badge--${kind}`}>{badgeWords(kind, progress, detail)}</span>;
}

/** Every kind the Components page's first row lays out, in its order; the two marks after them are drawn in rows (D3.5, D6.3). */
export const BADGE_KINDS = (Object.keys(WORDS) as BadgeKind[]).filter((kind) => kind !== "not-approved" && kind !== "no-key");

/** How a run ended, as the host's run records say it (`screens/history`'s results of the old tree). */
export type RunResult = "pass" | "fail" | "unsure" | "not_checked" | "done" | "cancelled" | "error" | "interrupted";

/**
 * A run's result as its badge (spec section 12, the badge words): a check's verdict as HELD,
 * NOT SURE or FAILED, a check that could not look as NOT CHECKED; a run a crashed or quit
 * process left unended (`interrupted`) is CANCELLED, which the glossary's "cancelled" covers:
 * stopped before it ended, by you or by Quit.
 */
export function resultBadge(result: RunResult): BadgeKind {
  const kinds: Record<RunResult, BadgeKind> = {
    pass: "held",
    fail: "failed",
    unsure: "not-sure",
    not_checked: "not-checked",
    done: "done",
    cancelled: "cancelled",
    error: "error",
    interrupted: "cancelled",
  };
  return kinds[result];
}
