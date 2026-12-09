// "Use it ▾" (frames 05a and 05b): a result's next step. In whizbang: find a task or tool,
// narrowed by a row of chips, the suggested ones first, each saying whether it is ready or
// what it still needs. In your app: the code that makes the same call, by language, for the
// way the engine is reached, what it needs and costs, and a button that copies it. The code
// itself is written by task B5b; here it is given.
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
}

export interface UseItProps {
  side: "whizbang" | "app";
  onSide?: (side: "whizbang" | "app") => void;
  /** In whizbang. */
  counts?: { tasks: number; tools: number };
  suggested?: NextStep[];
  others?: NextStep[];
  /** In your app. */
  language?: string;
  reach?: string;
  code?: string;
  needs?: string;
  guide?: string;
  onCopy?: () => void;
}

const LANGUAGES = ["Command line", "Python", "TypeScript", "curl", "MCP"];

function Row({ step }: { step: NextStep }) {
  return (
    <a class="use-it__row" href={step.href}>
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

export function UseIt({ side, onSide, counts, suggested = [], others = [], language = "Python", reach, code, needs, guide, onCopy }: UseItProps) {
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
          <input class="use-it__find" type="search" placeholder={COPY.useIt.find} aria-label={COPY.useIt.find} />
          <div class="use-it__chips" role="group" aria-label={COPY.useIt.find}>
            <button type="button" class="use-it__chip use-it__chip--on" aria-pressed="true">
              {COPY.useIt.all}
            </button>
            <button type="button" class="use-it__chip" aria-pressed="false">
              {COPY.useIt.tasks} <span class="use-it__count">{counts?.tasks ?? 0}</span>
            </button>
            <button type="button" class="use-it__chip" aria-pressed="false">
              {COPY.useIt.tools} <span class="use-it__count">{counts?.tools ?? 0}</span>
            </button>
          </div>
          <span class="use-it__group">{COPY.useIt.suggested}</span>
          {suggested.map((step) => (
            <Row step={step} key={step.href} />
          ))}
          {others.length ? <span class="use-it__rule" /> : null}
          {others.map((step) => (
            <Row step={step} key={step.href} />
          ))}
        </>
      ) : (
        <>
          <div class="use-it__languages">
            <Tabs label={COPY.useIt.language} current={language} tabs={LANGUAGES.map((one) => ({ id: one, label: one }))} />
            {reach ? <span class="use-it__reach">{`${reach} ▾`}</span> : null}
          </div>
          <pre class="use-it__source">
            <code>{code}</code>
          </pre>
          <div class="use-it__foot">
            {needs ? <p class="use-it__needs-line">{needs}</p> : null}
            <span class="use-it__acts">
              {guide ? (
                <a class="use-it__guide" href={guide}>
                  {COPY.useIt.guide}
                </a>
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
