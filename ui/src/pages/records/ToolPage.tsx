// A tool's page (frame D3b.2; plan mU, task B9b; O1-11, 22, 29, 43; P-F): `#/record/<name>`, the
// tool's or task's record read as a person's page (record.ts): where it sits and its mark, what
// it does, when to use it and when not, its examples with their pictures and what to look for
// (a blind spot marked), and beside them Try it, what it takes and gives, how well it works and
// its limits. The developer's file stays behind "The full record", shown as its text. Try this
// opens an example's pictures as a draft of the tool, running nothing; when the tool already has
// a draft not yet run, it asks first, in place, and replaces it only on a yes.
import { useEffect, useState } from "preact/hooks";
import { ApiError, type Client } from "../../api/client";
import { draftOf, localStore, saveDraft, type Draft } from "../../api/drafts";
import { tasksOf, type Hello, type Task } from "../../api/types";
import { Badge } from "../../components/Badge";
import { EmptyState } from "../../components/EmptyState";
import { LoadingRows } from "../../components/LoadingRows";
import { COPY } from "../../copy/glossary";
import { hrefOf } from "../../shell/routes";
import { toolFamily } from "../examples/examples";
import { markOf } from "../task/marks";
import { fixed, readRecord, recordPicture, type RecordExample, type ToolRecord } from "./record";

export interface ToolPageProps {
  client: Client;
  hello: Hello | null;
  name: string;
  go?: (hash: string) => void;
}

const go_ = (hash: string) => {
  window.location.hash = hash;
};

/** Where the page sits: "TOOLS · MEASURING", or the kit's name and "TASK". */
function placeOf(task: Task | undefined, name: string, hello: Hello | null): string {
  if (task && task.kind !== "primitive") {
    const kit = (hello?.kits ?? []).find((one) => one.id === task.kit);
    return `${(kit?.name ?? task.kit ?? "").toUpperCase()} · ${(task.kind === "loop" ? "LOOP" : "TASK")}`;
  }
  const family = toolFamily(name);
  return family ? `${COPY.toolPage.tools} · ${family.title.toUpperCase()}` : COPY.toolPage.tools;
}

/** Where its form is: a kit's task under its kit, a tool under tools. */
function formOf(task: Task | undefined, name: string): string {
  return hrefOf({ name: "kit", kit: task && task.kind !== "primitive" && task.kit ? task.kit : "tools", task: name });
}

function useRecord(client: Client, name: string): { markdown: string | null; problem: string | null } {
  const [read, setRead] = useState<{ markdown: string | null; problem: string | null }>({ markdown: null, problem: null });
  useEffect(() => {
    let live = true;
    setRead({ markdown: null, problem: null });
    client.bytes(`/api/records/${encodeURIComponent(name)}`).then(
      (blob) => blob.text().then((markdown) => live && setRead({ markdown, problem: null })),
      (error: unknown) => live && setRead({ markdown: null, problem: error instanceof ApiError && error.status === 404 ? COPY.toolPage.none(name) : error instanceof Error ? error.message : String(error) }),
    );
    return () => {
      live = false;
    };
  }, [client, name]);
  return read;
}

/** A record's picture, fetched with the token: its address, once it has come. */
function RecordPicture({ client, name, src, caption }: { client: Client; name: string; src: string; caption: string }) {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    const path = recordPicture(name, src);
    if (!path) return;
    const stop = new AbortController();
    client.blobUrl(path, stop.signal).then(
      (url) => !stop.signal.aborted && setShown(url),
      () => undefined,
    );
    return () => stop.abort();
  }, [client, name, src]);
  return (
    <figure class="tool-page__picture">
      <span class="tool-page__frame">{shown ? <img src={shown} alt={caption} /> : null}</span>
      <figcaption class="tool-page__caption">{caption}</figcaption>
    </figure>
  );
}

/** The draft an example of the record opens: its pictures given to the tool's inputs, in order. */
async function exampleDraft(client: Client, task: Task, record: ToolRecord, example: RecordExample, kit: string): Promise<Draft> {
  const values: Record<string, unknown> = {};
  const pictures: Draft["pictures"] = {};
  for (const [at, input] of example.inputs.entries()) {
    const picture = example.pictures[at];
    const path = picture ? recordPicture(record.name, picture.src) : null;
    if (!picture || !path) throw new Error(COPY.toolPage.none(record.name));
    const blob = await client.bytes(path);
    const stored = await client.uploadPicture(new File([blob], picture.src.split("/").pop() ?? "example.png", { type: "image/png" }));
    values[input.port] = stored.id;
    pictures[stored.id] = stored;
  }
  return { kit, task: task.name, values, pictures, at: Date.now() };
}

function Example({ client, task, record, example, kit, go }: { client: Client; task: Task | undefined; record: ToolRecord; example: RecordExample; kit: string; go: (hash: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Only an example whose every input is a picture the record shows can be opened as a draft.
  const tryable = !!task && example.inputs.length > 0 && example.inputs.length <= example.pictures.length && example.inputs.every((one) => one.type === "image");
  const form = formOf(task, record.name);
  const open = (sure: boolean) => {
    if (!task || busy) return;
    const store = localStore();
    if (!sure && draftOf(store, task.name)) {
      setAsking(true);
      return;
    }
    setAsking(false);
    setBusy(true);
    setProblem(null);
    exampleDraft(client, task, record, example, kit).then(
      (draft) => {
        saveDraft(store, draft);
        go(form);
      },
      (error: unknown) => {
        setBusy(false);
        setProblem(error instanceof Error ? error.message : String(error));
      },
    );
  };
  return (
    <section class="tool-page__example" aria-label={example.title || record.name}>
      <header class="tool-page__example-head">
        <h2 class="tool-page__example-title">
          {example.title}
          {example.blind ? <span class="tool-page__blind">{COPY.toolPage.blindSpot}</span> : null}
        </h2>
        {tryable ? (
          <button type="button" class="tool-page__try-this" disabled={busy} onClick={() => open(false)}>
            {busy ? COPY.toolPage.uploading : COPY.toolPage.tryThis}
          </button>
        ) : null}
      </header>
      {asking ? (
        <div class="example__ask tool-page__ask" role="group" aria-label={example.title}>
          <p class="example__question">{COPY.example.replace(task?.title ?? record.name)}</p>
          <div class="example__buttons">
            <button type="button" class="example__button example__button--main" onClick={() => open(true)}>
              {COPY.example.replaceDraft}
            </button>
            <button type="button" class="example__button" onClick={() => go(form)}>
              {COPY.example.openDraft}
            </button>
          </div>
        </div>
      ) : null}
      <div class="tool-page__pictures">
        {example.pictures.map((picture) => (
          <RecordPicture key={picture.src} client={client} name={record.name} src={picture.src} caption={picture.caption} />
        ))}
      </div>
      {example.look ? <p class="tool-page__look">{`What to look for: ${example.look}`}</p> : null}
      {problem ? (
        <p class="tool-page__problem" role="alert">
          {problem}
        </p>
      ) : null}
    </section>
  );
}

export function ToolPage({ client, hello, name, go = go_ }: ToolPageProps) {
  const { markdown, problem } = useRecord(client, name);
  const [full, setFull] = useState(false);
  const task = tasksOf(hello).find((one) => one.name === name);
  if (problem) return <EmptyState title={name} said={problem} action={{ label: COPY.kitMenu.home, href: hrefOf({ name: "home" }) }} />;
  if (markdown === null) return <LoadingRows />;
  const record = readRecord(name, markdown);
  const mark = markOf(name);
  const fields = (task?.fields ?? []).filter((field) => field.kind === "picture" || field.kind === "pictures" || field.kind === "artifact" || field.required);
  const takes = record.takes.length > 0 ? record.takes : fields.map((field) => ({ name: field.name, said: field.purpose ?? field.label ?? "" }));
  const outputs = task?.outputs ?? [];
  const kit = task && task.kind !== "primitive" && task.kit ? task.kit : "tools";
  const cost = [COPY.toolPage.opens, takes.length || outputs.length ? COPY.toolPage.shape(Math.max(1, takes.length), Math.max(1, outputs.length)) : "", [record.free ? COPY.toolPage.free : "", record.timed ? COPY.toolPage.timed(record.timed.ms, record.timed.size) : ""].filter(Boolean).join(", ")]
    .filter(Boolean)
    .join(" ")
    .replace(/([^.])$/, "$1.");
  return (
    <div class="tool-page">
      <article class="tool-page__main" aria-labelledby="tool-page-title">
        <div class="tool-page__place">{placeOf(task, name, hello)}</div>
        <h1 id="tool-page-title" class="tool-page__title">
          {task && task.kind !== "primitive" ? (task.title ?? name) : name}
          {mark ? <Badge kind={mark} /> : null}
        </h1>
        <p class="tool-page__what">{task?.purpose || record.what}</p>
        {record.use || record.dont ? (
          <div class="tool-page__when">
            {record.use ? (
              <section class="tool-page__box tool-page__box--use" aria-label={COPY.toolPage.useIt}>
                <h2 class="tool-page__box-title">{COPY.toolPage.useIt}</h2>
                <p>{record.use}</p>
              </section>
            ) : null}
            {record.dont ? (
              <section class="tool-page__box tool-page__box--dont" aria-label={COPY.toolPage.dont}>
                <h2 class="tool-page__box-title">{COPY.toolPage.dont}</h2>
                <p>{record.dont}</p>
              </section>
            ) : null}
          </div>
        ) : null}
        {record.examples.map((example, at) => (
          <Example key={`${example.title}-${at}`} client={client} task={task} record={record} example={example} kit={kit} go={go} />
        ))}
        {full ? <pre class="tool-page__full" aria-label={COPY.toolPage.full}>{markdown}</pre> : null}
      </article>
      <aside class="tool-page__side">
        {task ? (
          <section class="tool-page__try">
            <a class="button button--main tool-page__try-button" href={formOf(task, name)}>
              {task.kind === "primitive" ? COPY.toolPage.tryIt : COPY.toolPage.tryTask}
            </a>
            <p class="tool-page__cost">{cost}</p>
          </section>
        ) : null}
        {takes.length || outputs.length ? (
          <section class="tool-page__part" aria-label={COPY.toolPage.takesGives}>
            <h2 class="tool-page__caption-title">{COPY.toolPage.takesGives}</h2>
            <dl class="tool-page__ports">
              {takes.map((one) => (
                <div class="tool-page__port" key={`in-${one.name}`}>
                  <dt>{one.name}</dt>
                  <dd>{one.said}</dd>
                </div>
              ))}
              {outputs.map((one) => (
                <div class="tool-page__port tool-page__port--out" key={`out-${one.name}`}>
                  <dt>{one.name}</dt>
                  <dd>{one.type}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}
        {record.score ? (
          <section class="tool-page__part" aria-label={COPY.toolPage.howWell}>
            <h2 class="tool-page__caption-title">{COPY.toolPage.howWell}</h2>
            <p class="tool-page__score">
              <span class="tool-page__auc">{fixed(record.score.auc)}</span>
              <span class="tool-page__auc-said">{COPY.toolPage.auc(fixed(record.score.low), fixed(record.score.high), record.score.scored, record.score.items)}</span>
            </p>
            {record.score.said ? <p class="tool-page__said">{record.score.said}</p> : null}
          </section>
        ) : null}
        {record.limits.length ? (
          <section class="tool-page__part" aria-label={COPY.toolPage.limits}>
            <h2 class="tool-page__caption-title">{COPY.toolPage.limits}</h2>
            <ul class="tool-page__limits">
              {record.limits.map((limit) => (
                <li key={limit}>{limit}</li>
              ))}
            </ul>
          </section>
        ) : null}
        <p class="tool-page__record">
          <button type="button" class="tool-page__full-link" aria-expanded={full} onClick={() => setFull(!full)}>
            {full ? COPY.toolPage.hide : COPY.toolPage.full}
          </button>
          {` · ${COPY.toolPage.fullSaid}`}
        </p>
      </aside>
    </div>
  );
}
