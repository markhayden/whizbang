// "Use it ▾" (frames 05a and 05b): a result's next step. In whizbang: find a task or tool,
// narrowed by a row of chips, the suggested ones first, each saying whether it is ready or
// what it still needs. In your app: the code that makes the same call, by language, for the
// way the engine is reached, what it needs and costs, and a button that copies it. The code
// itself is written by task B5b (pages/run/useit/); here it is given, with the languages to
// pick from, the structured result's shape and what a copy did.
import { COPY } from "../copy/glossary";
import { Button } from "./Button";
import type { Tone } from "./kitTone";
import { MARKS, Segmented } from "./Segmented";
import { Tabs } from "./Tabs";

export interface NextStep {
  title: string;
  /** A tool's code name, after its title. */
  code?: string;
  line: string;
  /** A task's kit tone; a tool has a ring. */
  tone?: Tone;
  /** Ready, or what it still needs: "needs a box". */
  needs?: string;
  href: string;
  /** Done as it is followed: the draft it opens is kept first. */
  onPick?: (event: MouseEvent) => void;
}

export interface UseItProps {
  side: "whizbang" | "app";
  onSide?: (side: "whizbang" | "app") => void;
  /** The words a person typed to narrow the list, and which chip is on (task B3). */
  query?: string;
  onQuery?: (query: string) => void;
  chip?: "all" | "tasks" | "tools";
  onChip?: (chip: "all" | "tasks" | "tools") => void;
  /** In whizbang. */
  counts?: { tasks: number; tools: number };
  suggested?: NextStep[];
  others?: NextStep[];
  /** In your app: the language shown, and those to pick from (by default the five, by name). */
  language?: string;
  languages?: Array<{ id: string; label: string }>;
  onLanguage?: (id: string) => void;
  /** The structured result each call answers, and its title. */
  shape?: string;
  shapeTitle?: string;
  /** What the last copy did, in words. */
  copiedWords?: string;
  reach?: string;
  /** Whether the reach is a fixed word, with no menu after it (task B5b). */
  reachFixed?: boolean;
  code?: string;
  needs?: string;
  guide?: string;
  onCopy?: () => void;
}

const LANGUAGES = ["Command line", "Python", "TypeScript", "curl", "MCP"];

function Row({ step }: { step: NextStep }) {
  return (
    <a class="use-it__row" href={step.href} onClick={step.onPick}>
      <span class={step.tone ? `use-it__tone tone--${step.tone}` : "use-it__ring"} />
      <span class="use-it__words">
        <span class="use-it__title">
          {step.title}
          {step.code ? <span class="use-it__code"> {step.code}</span> : null}
        </span>
        <span class="use-it__line">{step.line}</span>
      </span>
      <span class={step.needs ? "use-it__needs" : "use-it__ready"}>{step.needs ?? COPY.useIt.ready}</span>
    </a>
  );
}

export function UseIt({ side, onSide, query, onQuery, chip = "all", onChip, counts, suggested = [], others = [], language = "Python", languages, onLanguage, shape, shapeTitle, copiedWords, reach, reachFixed, code, needs, guide, onCopy }: UseItProps) {
  const chipOf = (one: "all" | "tasks" | "tools") => ({ class: `use-it__chip${chip === one ? " use-it__chip--on" : ""}`, "aria-pressed": chip === one, onClick: () => onChip?.(one) });
  return (
    <div class={`use-it use-it--${side}`} role="dialog" aria-label={COPY.useIt.label}>
      <div class="use-it__switch">
        <Segmented
          label={COPY.useIt.label}
          current={side}
          onPick={(id) => onSide?.(id as "whizbang" | "app")}
          segments={[
            { id: "whizbang", label: COPY.useIt.whizbang, mark: MARKS.whizbang },
            { id: "app", label: COPY.useIt.app, mark: MARKS.code },
          ]}
        />
      </div>
      {side === "whizbang" ? (
        <>
          <input class="use-it__find" type="search" placeholder={COPY.useIt.find} aria-label={COPY.useIt.find} value={query} onInput={(event) => onQuery?.((event.currentTarget as HTMLInputElement).value)} />
          <div class="use-it__chips" role="group" aria-label={COPY.useIt.find}>
            <button type="button" {...chipOf("all")}>
              {COPY.useIt.all}
            </button>
            <button type="button" {...chipOf("tasks")}>
              {COPY.useIt.tasks} <span class="use-it__count">{counts?.tasks ?? 0}</span>
            </button>
            <button type="button" {...chipOf("tools")}>
              {COPY.useIt.tools} <span class="use-it__count">{counts?.tools ?? 0}</span>
            </button>
          </div>
          {suggested.length ? <span class="use-it__group">{COPY.useIt.suggested}</span> : null}
          {suggested.map((step, index) => (
            <Row step={step} key={`suggested-${index}`} />
          ))}
          {others.length ? <span class="use-it__rule" /> : null}
          {others.map((step, index) => (
            <Row step={step} key={`other-${index}`} />
          ))}
        </>
      ) : (
        <>
          <div class="use-it__languages">
            <Tabs label={COPY.useIt.language} current={language} tabs={languages ?? LANGUAGES.map((one) => ({ id: one, label: one }))} onPick={onLanguage} />
            {reach ? <span class="use-it__reach">{reachFixed ? reach : `${reach} ▾`}</span> : null}
          </div>
          <pre class="use-it__source">
            <code>{code}</code>
          </pre>
          <div class="use-it__foot">
            {needs ? <p class="use-it__needs-line">{needs}</p> : null}
            {shape ? (
              <div class="use-it__shape">
                {shapeTitle ? <span class="use-it__shape-title">{shapeTitle}</span> : null}
                <pre class="use-it__shape-code">
                  <code>{shape}</code>
                </pre>
              </div>
            ) : null}
            <span class="use-it__acts">
              {guide ? (
                <a class="use-it__guide" href={guide}>
                  {COPY.useIt.guide}
                </a>
              ) : null}
              {copiedWords ? (
                <span class="use-it__copied" role="status">
                  {copiedWords}
                </span>
              ) : null}
              <Button kind="main" onClick={onCopy}>
                {COPY.useIt.copy} <span class="use-it__key">⌘C</span>
              </Button>
            </span>
          </div>
        </>
      )}
    </div>
  );
}
