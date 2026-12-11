// "Use it › In your app" (frame 05b; plan mU, task B5b; D-05): a run's calls, as the host
// writes them from the store's records (`GET /api/runs/{id}/calls`, ADR 0041's row of
// B5b): the run's call and each run its record links it to before it, in five forms. The
// page writes no code of its own; it shows the host's text as text, a form at a time, and
// says what the forms need and which inputs are files you give. Pure, so it is tested
// alone (calls.test.ts).
import type { Client } from "../../../api/client";
import { COPY } from "../../../copy/glossary";

export type FormName = "cli" | "python" | "typescript" | "curl" | "mcp";

/** The forms, in the order the page shows them. */
export const FORMS: readonly FormName[] = ["cli", "python", "typescript", "curl", "mcp"];

export interface Form {
  form: FormName;
  /** The code, or null when no such form says the calls. */
  text: string | null;
  /** Why not, when it is null. */
  why: string | null;
}

export interface Placeholder {
  name: string;
  id: string;
  port: string;
  several: boolean;
}

export interface Calls {
  run: string | null;
  calls: Array<{ call: number; run: string; action: string; before: { call: number; link: string } | null }>;
  placeholders: Placeholder[];
  several: boolean;
  /** Whether runs before the first call were left out at the host's limit. */
  cut_short?: boolean;
  forms: Form[];
}

/** A run's calls in five forms. */
export function fetchCalls(client: Client, run: string): Promise<Calls> {
  return client.request<Calls>("GET", `/api/runs/${encodeURIComponent(run)}/calls`);
}

/** What the page shows of one form: its code, or why there is none; and its lines below. */
export interface Shown {
  code: string;
  said: boolean;
  reach: string;
  needs: string;
}

/** One form as the tab shows it. */
export function shownOf(calls: Calls, form: FormName): Shown {
  const one = calls.forms.find((each) => each.form === form);
  const said = typeof one?.text === "string";
  return {
    code: said ? (one!.text as string) : `${COPY.useIt.notSaid}: ${one?.why ?? ""}`,
    said,
    reach: COPY.useIt.reach[form],
    needs: [COPY.useIt.calls(calls.calls.length), ...(calls.cut_short ? [COPY.useIt.cutShort] : []), COPY.useIt.needs[form], ...placeholderLines(calls)].join(" · "),
  };
}

/** What the page says of the placeholders: the files you give, and each that more than one run made. */
export function placeholderLines(calls: Calls): string[] {
  const lines: string[] = [];
  const given = calls.placeholders.filter((one) => !one.several).map((one) => one.name);
  if (given.length) lines.push(COPY.useIt.given(given.join(", ")));
  for (const one of calls.placeholders.filter((each) => each.several)) lines.push(COPY.useIt.several(one.name));
  return lines;
}

/** Writes text to the clipboard: whether it could. */
export async function copied(text: string, clipboard: Pick<Clipboard, "writeText"> | undefined = typeof navigator !== "undefined" ? navigator.clipboard : undefined): Promise<boolean> {
  if (!clipboard?.writeText) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
