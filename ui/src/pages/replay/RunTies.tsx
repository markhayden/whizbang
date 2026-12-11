// What ties an ended run to others, at the top of its page (plan mU, task B9a): the chain it
// is a step of, when the page keeps one that names it, and its replay's report, when it is a
// replay. Nothing when it is neither.
import type { Client } from "../../api/client";
import { localStore } from "../../api/drafts";
import type { RunRecordView } from "../../api/resume";
import { chainOfRun, replayedOf } from "../bundles/bundling";
import { ChainCard } from "../chain/ChainCard";
import { ReplayReport } from "./ReplayReport";

export function RunTies({ client, record }: { client: Client; record: RunRecordView }) {
  const replayed = replayedOf(record);
  const chained = chainOfRun(localStore(), record.run) !== null;
  if (!replayed && !chained) return null;
  return (
    <div class="run-ties">
      {chained ? <ChainCard client={client} run={record.run} title={record.title ?? null} /> : null}
      {replayed ? <ReplayReport client={client} run={record.run} /> : null}
    </div>
  );
}
