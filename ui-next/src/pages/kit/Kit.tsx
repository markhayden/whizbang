// A kit's page (frame D3.2; O1-01, 84; P-D): the kit's mark in its tone, its name and line,
// how many tasks, tools and examples it holds and the way to its runs; then every recipe as a
// card (what kind it is, what it does, what it takes and makes, the tools it uses) whose Start
// opens its form as a draft; then the kit's examples, each opened as a draft of its task after
// asking when that task has a draft not yet run, or, with none, D4.01's empty state.
import { useEffect, useState } from "preact/hooks";
import { ApiError, type Client } from "../../api/client";
import { draftOf, localStore, saveDraft } from "../../api/drafts";
import { draftOfExample, listExamples, openExample, type Example } from "../../api/examples";
import type { Hello, HelloKit, Task } from "../../api/types";
import { EmptyState } from "../../components/EmptyState";
import { ExampleCard } from "../../components/ExampleCard";
import { kitTone, type Tone } from "../../components/kitTone";
import { COPY } from "../../copy/glossary";
import { hrefOf } from "../../shell/routes";
import { useStored } from "../homepage/StoredPicture";

export interface KitProps {
  hello: Hello | null;
  client: Client;
  kit: string;
  go?: (hash: string) => void;
}

const goTo = (hash: string) => {
  window.location.hash = hash;
};

/** The most step marks a card draws before it says the number alone. */
const MARKS = 10;

/** The kit hello lists under this id, with its place in the list. */
export function kitOf(hello: Hello | null, id: string): { kit: HelloKit; index: number } | null {
  const kits = Array.isArray(hello?.kits) ? hello.kits : [];
  const index = kits.findIndex((kit) => kit.id === id);
  return index < 0 ? null : { kit: kits[index]!, index };
}

/** A kit's line as its page's heading says it: the first letter a capital. */
function headed(line: string): string {
  return line ? line.charAt(0).toUpperCase() + line.slice(1) : line;
}

export function Kit({ hello, client, kit: id, go = goTo }: KitProps) {
  const found = kitOf(hello, id);
  const [examples, setExamples] = useState<Example[]>([]);
  useEffect(() => {
    let live = true;
    listExamples(client).then(
      (listed) => live && setExamples(listed),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [client]);
  if (!found) return <EmptyState said={COPY.kitPage.unknown(id)} action={{ label: COPY.kitMenu.home, href: hrefOf({ name: "home" }) }} />;
  const { kit, index } = found;
  const tone = kitTone(index);
  const name = kit.name ?? kit.id;
  const tasks = Array.isArray(kit.tasks) ? kit.tasks : [];
  const kits = Array.isArray(hello?.kits) ? hello.kits : [];
  const ours = examples.filter((example) => example.known && (example.kit === kit.id || tasks.some((task) => task.name === example.task)));
  return (
    <div class="kit-page">
      <header class="kit-page__head">
        <span class="kit-page__lead">
          <span class={`kit-page__mark tone--${tone}`}>
            <svg width="30" height="30" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M4 13l6-9 6 9" class="kit-page__glyph" />
              <path d="M3 16h14" class="kit-page__glyph" />
            </svg>
          </span>
          <span class="kit-page__words">
            <span class="kit-page__names">
              <h1 class="kit-page__name">{name}</h1>
              <span class={`kit-page__line kit-tone--${tone}`}>{headed(kit.line ?? "")}</span>
            </span>
            <span class="kit-page__said">{COPY.kitPage.line}</span>
          </span>
        </span>
        <span class="kit-page__side">
          <span class="kit-page__counts">{COPY.kitPage.counts(tasks.length, typeof kit.tools === "number" ? kit.tools : 0, ours.length)}</span>
          <a class="kit-page__runs" href={hrefOf({ name: "history", query: new URLSearchParams({ kit: kit.id }) })}>
            {COPY.kitPage.runs(name)}
          </a>
        </span>
      </header>

      <section class="kit-page__section" aria-labelledby="kit-recipes">
        <div class="kit-page__section-head">
          <h2 class="kit-page__section-title" id="kit-recipes">
            {COPY.kitPage.recipes} <span class="kit-page__count">{tasks.length}</span>
          </h2>
          <span class="kit-page__note">{COPY.kitPage.recipesNote}</span>
        </div>
        {tasks.length === 0 ? (
          <p class="kit-page__none">{COPY.kitPage.noTasks}</p>
        ) : (
          <div class="kit-page__recipes">
            {tasks.map((task) => (
              <Recipe key={task.name} kit={kit.id} task={task} tone={tone} usesName={kits.find((one) => one.id === task.uses)?.name ?? task.uses ?? ""} usesTone={kitTone(Math.max(0, kits.findIndex((one) => one.id === task.uses)))} />
            ))}
          </div>
        )}
      </section>

      <section class="kit-page__section kit-page__examples" aria-labelledby="kit-examples">
        <div class="kit-page__section-head">
          <h2 class="kit-page__section-title" id="kit-examples">
            {COPY.kitPage.examples} <span class="kit-page__count">{ours.length}</span>
          </h2>
          <span class="kit-page__note">{COPY.kitPage.examplesNote}</span>
        </div>
        {ours.length === 0 ? (
          <EmptyState place={COPY.kitPage.examplesPlace(name)} title={COPY.kitPage.noExamples(name)} said={COPY.kitPage.noExamplesSaid} />
        ) : (
          <div class="kit-page__example-row">
            {ours.map((example) => (
              <Try key={example.id} client={client} example={example} go={go} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Recipe({ kit, task, tone, usesName, usesTone }: { kit: string; task: Task; tone: Tone; usesName: string; usesTone: Tone }) {
  const steps = Array.isArray(task.tools) ? task.tools : [];
  const kind =
    task.kind === "loop" ? (
      <span class={`recipe__kind kit-tone--${task.uses ? usesTone : tone}`}>{task.uses ? `${COPY.kitPage.loop} · ${COPY.kitPage.usesKit(usesName)}` : COPY.kitPage.loop}</span>
    ) : (
      <span class="recipe__kind">
        <span class="recipe__marks" aria-hidden="true">
          {steps.slice(0, MARKS).map((_, at) => (
            <span class={`recipe__mark tone--${tone}`} key={at} />
          ))}
        </span>
        {COPY.kitPage.steps(steps.length)}
      </span>
    );
  return (
    <article class="recipe" aria-labelledby={`recipe-${task.name}`}>
      <div class="recipe__top">{kind}</div>
      <h3 class="recipe__title" id={`recipe-${task.name}`}>
        {task.title ?? task.name}
      </h3>
      <p class="recipe__said">{task.purpose ?? ""}</p>
      <div class="recipe__foot">
        <span class="recipe__shape">{task.shape ?? ""}</span>
        <a class={`recipe__start kit-tone--${tone}`} href={hrefOf({ name: "kit", kit, task: task.name })} aria-label={`${COPY.kitPage.start} ${task.title ?? task.name}`}>
          {COPY.kitPage.start}
        </a>
      </div>
      {steps.length ? (
        <p class="recipe__uses">
          {`${COPY.kitPage.uses} `}
          {steps.map((tool, at) => (
            <span key={`${tool}-${at}`}>
              {at ? " · " : ""}
              <a class="recipe__tool" href={hrefOf({ name: "record", record: tool })}>
                {tool}
              </a>
            </span>
          ))}
        </p>
      ) : null}
    </article>
  );
}

/** One example, opened as a draft of its task; it asks first when that task has a draft not yet run. */
function Try({ client, example, go }: { client: Client; example: Example; go: (hash: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const picture = useStored(client, example.picture ?? null);
  const open = (sure: boolean) => {
    const store = localStore();
    if (!sure && draftOf(store, example.task)) {
      setAsking(true);
      return;
    }
    setProblem(null);
    openExample(client, example.id).then(
      (opened) => {
        const draft = draftOfExample(opened, Date.now());
        saveDraft(store, draft);
        go(hrefOf({ name: "kit", kit: draft.kit || "tools", task: draft.task }));
      },
      (error: unknown) => setProblem(error instanceof ApiError ? error.message : String(error)),
    );
  };
  return (
    <div class="kit-page__example">
      <ExampleCard
        picture={picture}
        name={example.name}
        line={example.title ?? example.task}
        asking={asking ? (example.title ?? example.task) : undefined}
        onOpen={() => open(false)}
        onReplace={() => open(true)}
        onOpenDraft={() => go(hrefOf({ name: "kit", kit: example.kit || "tools", task: example.task }))}
      />
      {problem ? (
        <p class="kit-page__problem" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
