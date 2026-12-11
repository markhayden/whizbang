// What quitting would leave, and what it left (frames D3b.3 and D3b.3b; plan mU, task B9b;
// ADR 0041, "Stopping"): each run still going, where it is and what it has been charged; what
// it asked and has no answer to, which stays held and is charged at its most if it never
// answers (spec section 5, "Money"). Read from the host before quitting, as the run's page
// reads a run: the open runs, then each one's events and books. Pure but for `readGoing`.
import type { Client } from "../../api/client";
import type { Hello, Polled } from "../../api/types";
import { tasksOf } from "../../api/types";

const IDENTITY = /^sha256:[0-9a-f]{64}$/;

/** One run still going, as the dialog shows it. */
export interface Going {
  run: string;
  title: string;
  /** The picture it was given first, to show small. */
  picture: string | null;
  /** The step it is at, by its name. */
  step: string;
  /** How many calls to a model have been answered. */
  answered: number;
  started_ms: number;
  spent: number;
  /** What it holds beyond what it spent: asked and not answered yet. */
  held: number;
}

/** What quitting now would cancel and account for, summed. */
export interface Accounting {
  going: Going[];
  charged: number;
  answered: number;
  held: number;
  /** What is going could not be read: the dialog says so rather than "nothing is running". */
  unread?: boolean;
}

/** A run going, from its listing and its poll. */
export function goingOf(open: { run: string; action: string; started_ms: number }, polled: Polled | null, hello: Hello | null): Going {
  const events = (polled?.events ?? []).map((line) => line.event).filter((event) => event != null);
  const started = events.filter((event) => event.kind === "step_started");
  const step = started.length ? (started[started.length - 1] as { step: string }).step : "";
  const answered = events.filter((event) => event.kind === "answered").length;
  const values = Object.values(polled?.arguments ?? {}).flatMap((value) => (Array.isArray(value) ? value : [value]));
  const picture = (values.find((value) => typeof value === "string" && IDENTITY.test(value)) as string | undefined) ?? null;
  const spent = Math.max(0, polled?.spent ?? 0);
  const reserved = Math.max(0, polled?.reserved ?? 0);
  const task = tasksOf(hello).find((one) => one.name === open.action);
  return { run: open.run, title: task?.title ?? open.action, picture, step, answered, started_ms: open.started_ms, spent, held: Math.max(0, reserved - spent) };
}

export function accountingOf(going: Going[]): Accounting {
  return {
    going,
    charged: going.reduce((sum, one) => sum + one.spent, 0),
    answered: going.reduce((sum, one) => sum + one.answered, 0),
    held: going.reduce((sum, one) => sum + one.held, 0),
  };
}

/**
 * The runs going and what each has been charged and holds, read from the host one request at
 * a time, so the read takes one connection beside the run page's polls and pictures, and the
 * two kept free for Stop and Quit stay free (connections.spec.ts).
 */
export async function readGoing(client: Client, hello: Hello | null): Promise<Accounting> {
  const going: Going[] = [];
  for (const one of await client.openRuns()) {
    const polled = await client.request<Polled>("GET", `/api/runs/${encodeURIComponent(one.run)}?after=0`).catch(() => null);
    going.push(goingOf(one, polled, hello));
  }
  return accountingOf(going);
}
