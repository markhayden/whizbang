// A run's report (plan mU, task B7; frame D3.4; carried in meaning from ui/src/screens/report):
// its head in the page, from the run's record (the run, when, how long, what it cost; its task
// in its kit's tone and its badge; how it came out; Copy command and Export), what the page
// keeps beside the evidence (the inputs the run kept, what it measured, the run it continued),
// and then the evidence itself (its steps, masks, cost, verdict, findings and places) in the
// document the host made from the record, shown in the isolated frame: a sandbox with nothing
// allowed, so the document runs nothing and reaches neither the page nor the API (ADR 0043).
// Export saves that document as one file, its pictures inside it, the run as a bundle, or the
// run's archive as a `.tar` (Export run).
import { useEffect, useState } from "preact/hooks";
import { ApiError, IDENTITY, type Client } from "../../api/client";
import { fetchRecord, type RunRecordView } from "../../api/resume";
import { tasksOf, type Hello } from "../../api/types";
import { Badge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { ExportMenu, type ExportKind } from "../../components/ExportMenu";
import { kitTone } from "../../components/kitTone";
import { COPY } from "../../copy/glossary";
import { middle } from "../../format";
import { IsolatedFrame } from "../../isolated/isolated";
import { hrefOf } from "../../shell/routes";
import { useStored } from "../homepage/StoredPicture";
import { reportOf, save, taskOfReport } from "../history/calls";
import { CommandShown, useCopyCommand } from "../history/command";
import { endBadge } from "../run/steps";
import { eyebrowOf, fileName, measuredOf, saidOf } from "./said";

export interface ReportProps {
  id: string;
  client: Client;
  hello: Hello | null;
}

function problemOf(error: unknown): string {
  return error instanceof ApiError ? error.message : String(error);
}

/** One input the run kept: its picture when it is one, its port and its identity. */
function Kept({ client, port, type, id }: { client: Client; port: string; type: string; id: string }) {
  const src = useStored(client, type === "image" && IDENTITY.test(id) ? id : null, 96);
  return (
    <li class="report__kept">
      <span class="report__kept-picture">{src ? <img src={src} alt="" /> : null}</span>
      <span class="report__kept-words">
        <span class="report__kept-port">{port}</span>
        <span class="report__kept-id">{`${type} · ${middle(id, 18)}`}</span>
      </span>
    </li>
  );
}

/** What the page keeps beside the evidence: the inputs, the measurements, the run it continued. */
function Beside({ client, record }: { client: Client; record: RunRecordView }) {
  const measured = (record.measurements ?? []).filter((one) => typeof one.name === "string" && typeof one.value === "number").map(measuredOf);
  return (
    <div class="report__beside">
      {record.inputs.length > 0 ? (
        <section class="report__section" aria-label={COPY.report.kept}>
          <h2 class="report__caption">{COPY.report.kept}</h2>
          <ul class="report__inputs">
            {record.inputs.map((one) => (
              <Kept client={client} key={`${one.port}-${one.id}`} port={one.port} type={one.type} id={one.id} />
            ))}
          </ul>
        </section>
      ) : null}
      {measured.length > 0 ? (
        <section class="report__section" aria-label={COPY.report.measured}>
          <h2 class="report__caption">{COPY.report.measured}</h2>
          <dl class="report__measured">
            {measured.map((one) => (
              <div class="report__measure" key={one.name}>
                <dt>{one.name}</dt>
                <dd>{one.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      {record.continued ? (
        <section class="report__section" aria-label={COPY.report.continued}>
          <h2 class="report__caption">{COPY.report.continued}</h2>
          <p class="report__continued">
            {record.continued.gone ? (
              COPY.report.continues(record.continued.run, record.continued.step)
            ) : (
              <a href={hrefOf({ name: "report", id: record.continued.run })}>{COPY.report.continues(record.continued.run, record.continued.step)}</a>
            )}
            {record.continued.gone ? ` ${COPY.report.gone}` : null}
          </p>
        </section>
      ) : null}
    </div>
  );
}

export function Report({ id, client, hello }: ReportProps) {
  const [html, setHtml] = useState<string | null>(null);
  const [record, setRecord] = useState<RunRecordView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [recordProblem, setRecordProblem] = useState<string | null>(null);
  const [bundling, setBundling] = useState<"bundle" | "archive" | null>(null);
  const { copied, copy, close } = useCopyCommand(client);
  useEffect(() => {
    let live = true;
    setHtml(null);
    setRecord(null);
    setProblem(null);
    setRecordProblem(null);
    reportOf(client, id).then(
      (made) => live && setHtml(made),
      (error: unknown) => live && setProblem(problemOf(error)),
    );
    fetchRecord(client, id).then(
      (found) => live && setRecord(found),
      (error: unknown) => live && setRecordProblem(COPY.report.noRecord(problemOf(error))),
    );
    return () => {
      live = false;
    };
  }, [client, id]);
  const task = (html && taskOfReport(html)) ?? record?.action ?? null;
  const known = tasksOf(hello).find((one) => one.name === record?.action);
  const kitAt = (hello?.kits ?? []).findIndex((one) => one.id === known?.kit);
  const title = record?.title ?? known?.title ?? record?.action ?? COPY.run.title;
  const pick = (kind: ExportKind) => {
    setExporting(false);
    setSaved(null);
    if (kind === "page") {
      if (html === null) return;
      const name = fileName(task, id, "html");
      save(new Blob([html], { type: "text/html" }), name);
      setSaved(COPY.report.saved(name));
      return;
    }
    // One download at a time: a second pick while one is written starts no second download.
    if (bundling) return;
    const archive = kind === "archive";
    setBundling(archive ? "archive" : "bundle");
    client.bytes(`/api/runs/${encodeURIComponent(id)}/${archive ? "export" : "bundle"}`).then(
      (blob) => {
        setBundling(null);
        const name = fileName(task, id, archive ? "tar" : "whizbang-bundle");
        save(blob, name);
        setSaved(COPY.report.saved(name));
      },
      (error: unknown) => {
        setBundling(null);
        setProblem(problemOf(error));
      },
    );
  };
  return (
    <div class="report">
      <header class="report__head">
        <div class="report__lead">
          <p class="report__eyebrow">{record ? eyebrowOf(record) : COPY.report.eyebrow(id, "", "", "")}</p>
          <div class="report__names">
            {kitAt >= 0 ? <span class={`report__tone tone--${kitTone(kitAt)}`} /> : <span class="report__tone report__tone--tool" />}
            <h1 class="report__title">{title}</h1>
            {record ? <Badge kind={endBadge(record.outcome, record.verdict?.word)} /> : null}
          </div>
          {record ? <p class="report__said">{saidOf(record)}</p> : null}
          <p class="report__links">
            <a href={hrefOf({ name: "run", id })}>{COPY.report.back}</a>
            {record?.action ? (
              <>
                {" · "}
                <a href={hrefOf({ name: "history", query: new URLSearchParams({ task: record.action }) })}>{COPY.report.earlier}</a>
              </>
            ) : null}
          </p>
        </div>
        <div class="report__actions">
          <Button onClick={() => copy(id)}>{COPY.command.copy}</Button>
          <span class="report__export">
            <Button kind="main" pressed={exporting} onClick={() => setExporting(!exporting)}>
              {`${COPY.report.export} ▾`}
            </Button>
            {exporting ? <ExportMenu onPick={pick} /> : null}
          </span>
        </div>
      </header>
      {copied ? (
        <div class="report__command">
          <CommandShown copied={copied} onClose={close} />
        </div>
      ) : null}
      {bundling ? (
        <p class="report__saved" role="status">
          {bundling === "archive" ? COPY.report.archiving : COPY.report.bundling}
        </p>
      ) : null}
      {recordProblem ? (
        <p class="report__problem" role="alert">
          {recordProblem}
        </p>
      ) : null}
      {saved ? (
        <p class="report__saved" role="status">
          {saved}
        </p>
      ) : null}
      {problem ? (
        <p class="report__problem" role="alert">
          {problem}
        </p>
      ) : null}
      {record ? <Beside client={client} record={record} /> : null}
      {html !== null ? <IsolatedFrame html={html} title={COPY.report.frame(id)} /> : problem ? null : <p class="report__making">{COPY.report.making}</p>}
    </div>
  );
}
