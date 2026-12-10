// Painting (plan mU, task B4a; frame D1.5, the family's rules): fill, paste, apply and render.
// The viewer opens on Swipe, before on the left and after on the right; Before, After and
// Painted area are the other views, Painted area the mask that was used in the mask view,
// never worked out from which pixels changed. fill's answer says the share it repainted
// (`painted_share`, D-04) and that nothing outside the mask changed. A picture with clear
// pixels is drawn on a checkerboard (O1-49). The main button is Save picture; render's is
// Save cut-out.
import type { RunRecordView } from "../../api/resume";
import { COPY, shareText } from "../../copy/glossary";
import { inputsOf, outputsOf, pictureOfRecord, type Answer, type Fact } from "../family";

export function paintingAnswer(record: RunRecordView): Answer {
  const tool = record.action ?? "";
  const made = outputsOf(record, "image")[0] ?? null;
  const mask = inputsOf(record, "mask")[0]?.id ?? outputsOf(record, "mask")[0]?.id ?? null;
  const words = COPY.result.painting;
  const facts: Fact[] = [];
  let said: string;
  const painted = typeof record.painted_share === "number" ? record.painted_share : null;
  if (tool === "fill" && painted !== null) {
    said = words.fill(shareText(painted));
    facts.push({ label: COPY.result.facts.changed, value: COPY.result.share(painted) }, { label: COPY.result.facts.outside, value: COPY.result.facts.untouched });
  } else if (tool === "paste") said = words.paste;
  else if (tool === "apply") said = words.apply;
  else if (tool === "render") said = words.render;
  else said = words.painted(tool);
  const before = tool === "render" ? null : (inputsOf(record, "image")[0]?.id ?? pictureOfRecord(record));
  return {
    family: "painting",
    said,
    facts,
    main: made ? { kind: tool === "render" ? "save-cutout" : "save-picture", label: tool === "render" ? COPY.result.save.cutout : COPY.result.save.picture, of: made.id } : null,
    shows: { before, after: made?.id ?? null, mask, maskBefore: null, kind: "picture" },
    faint: [],
    found: [],
    missing: [],
    key: mask ? ["painted"] : [],
    tool,
  };
}
