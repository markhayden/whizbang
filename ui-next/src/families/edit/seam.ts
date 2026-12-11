// Heal a seam (plan mU, task B4b; frame D2.2): the panorama it made over the one it was given,
// and a view of its seam, the two ends meeting in the middle, before and after (O1-68). The
// share it repainted is the record's (D-04).
import type { RunRecordView } from "../../api/resume";
import { COPY, shareText } from "../../copy/glossary";
import { editMain, plainShows } from "../answers";
import { outputPanes, type Answer } from "../family";

export function seamAnswer(record: RunRecordView): Answer {
  const shows = plainShows(record);
  const share = record.painted_share;
  return {
    family: "edit",
    said: typeof share === "number" ? COPY.result.seam.healed(shareText(share)) : COPY.result.seam.healedOnly,
    facts: typeof share === "number" ? [{ label: COPY.result.facts.changed, value: COPY.result.share(share) }] : [],
    main: editMain(record),
    shows: { ...shows, mask: null },
    faint: [],
    found: [],
    missing: [],
    key: [],
    tool: "edit",
    ...(shows.before ? { opens: "seam" } : {}),
    views: [...(shows.before ? [{ id: "seam", label: COPY.result.geometry.seamView, kind: "seam" as const, before: shows.before, after: shows.after, legend: COPY.result.geometry.seamKey }] : []), ...outputPanes(record, [shows.after])],
  };
}
