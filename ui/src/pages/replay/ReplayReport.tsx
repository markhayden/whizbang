// A replay's report, at the top of its result (plan mU, task B9a; frame D3.8, B): reproduced;
// where it differs from the run it replays, with what changed in the setup since; where it
// diverged; or why it could not be answered offline. Read from the host once the replay has
// ended; every word in it was escaped by the host and is put in as text.
import { useEffect, useState } from "preact/hooks";
import { ApiError, type Client } from "../../api/client";
import { COPY } from "../../copy/glossary";
import { middle } from "../../format";
import { amount } from "../../shell/money";
import { hrefOf } from "../../shell/routes";
import { fetchReplayReport, reportTitle, type ReplayReport as Report } from "../bundles/bundling";
import "../bundles/bundles.css";

/** The report's look: its tone by how it came out. */
function toneOf(report: Report["report"]): string {
  return report === "reproduced" ? "pass" : report === "differs" ? "warn" : "fail";
}

/** The report as the frame lays it out: headline, how it ran, and what differs. */
export function ReportView({ report }: { report: Report }) {
  const facts = COPY.replayRun.facts(report.mode, amount(report.spent_micros / 1_000_000));
  return (
    <section class={`replay-report replay-report--${toneOf(report.report)}`} role="region" aria-label={COPY.replayRun.report}>
      <div class="replay-report__head">
        <h2 class="replay-report__title">{reportTitle(report)}</h2>
        <span class="replay-report__facts">{facts}</span>
      </div>
      <p class="replay-report__of">{COPY.replayRun.of(report.of)}</p>
      {report.report === "reproduced" ? <p class="replay-report__said">{COPY.replayRun.reproduced}</p> : null}
      {report.report === "diverged" ? <p class="replay-report__said">{report.stopped?.why ?? COPY.replayRun.diverged}</p> : null}
      {report.report === "unanswerable" && report.stopped ? <p class="replay-report__said">{report.stopped.why}</p> : null}
      {report.differences.length > 0 ? (
        <ol class="replay-report__differences">
          {report.differences.map((one, at) => (
            <li class="replay-report__difference" key={at}>
              {`${one.place} · ${one.what} · ${middle(one.original, 20)} → ${middle(one.replay, 20)}`}
            </li>
          ))}
          {report.more > 0 ? <li class="replay-report__difference">{COPY.replayRun.andMore(report.more)}</li> : null}
        </ol>
      ) : null}
      {report.settings.length > 0 ? (
        <p class="replay-report__settings">
          {`${COPY.replayRun.settings} ${report.settings.map((one) => `${one.place} ${one.what} ${one.original} → ${one.replay}`).join("; ")}.`}
        </p>
      ) : null}
      {report.report === "differs" ? (
        <a class="replay-report__compare" href={hrefOf({ name: "compare", baseline: report.of, attempt: report.replay })}>
          {COPY.replayRun.compare}
        </a>
      ) : null}
    </section>
  );
}

/** The report of the replay `run`, read once it has ended; nothing while it is read, its refusal if it has none. */
export function ReplayReport({ client, run }: { client: Client; run: string }) {
  const [report, setReport] = useState<Report | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setReport(null);
    setProblem(null);
    fetchReplayReport(client, run).then(
      (answer) => live && setReport(answer),
      (error: unknown) => live && setProblem(error instanceof ApiError ? error.message : String(error)),
    );
    return () => {
      live = false;
    };
  }, [client, run]);
  if (report) return <ReportView report={report} />;
  return (
    <section class="replay-report" role="region" aria-label={COPY.replayRun.report}>
      <p class="replay-report__said">{problem ?? COPY.replayRun.reading}</p>
    </section>
  );
}
