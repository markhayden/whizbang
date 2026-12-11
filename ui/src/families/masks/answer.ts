// Making masks and Shaping masks (plan mU, task B4a; frames D1.2 and D1.1, each family's
// rules): a mask comes out, shown in the mask view (D1.1b). A new mask opens on the Mask
// view, veil and outline only; one made from a mask you have (invert, protect, subtract)
// and every shaped mask opens on Changes, against the mask before. The answer says what
// went in and the share the mask covers, from the record: each mask's `share` (task B0f),
// select's masks given and kept and tighten's stroke and mask areas (their reports), and
// the setting in words from the call. The main button is Save mask (O1-89).
import type { RunRecordView } from "../../api/resume";
import { COPY, shareText } from "../../copy/glossary";
import { inputsOf, measured, numberArgument, outputsOf, pictureOfRecord, type Answer, type Fact, type KeyItem } from "../family";

const BEFORE_MAKING = ["invert", "protect", "subtract"];

/** A mask's share, in words, or that it is not known. */
function share(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? shareText(value) : COPY.result.masks.unknownShare;
}

/**
 * The setting of a shaping tool, in words, from its call; said to be unknown when the record
 * does not hold it, never read as 0. plug's share is its default when not given.
 */
function settingOf(record: RunRecordView): string {
  const masks = COPY.result.masks;
  const given = (name: string) => numberArgument(record, name);
  const px = (value: number | null) => (value === null ? masks.unknownSetting : masks.px(value));
  switch (record.action) {
    case "grow": {
      const all = given("px");
      return all === null ? masks.unknownSetting : masks.growSetting(all, given("down_px") ?? 0);
    }
    case "shrink":
      return px(given("px"));
    case "close":
      return px(given("radius_px"));
    case "plug":
      return `${Math.round((given("max_share") ?? PLUG_SHARE) * 100)}%`;
    case "feather":
      return px(given("sigma_px"));
    default:
      return "";
  }
}

/** plug's share of the shape when the call does not give one (its descriptor's default). */
const PLUG_SHARE = 0.1;

export function masksAnswer(record: RunRecordView, family: "making" | "shaping"): Answer {
  const made = outputsOf(record, "mask")[0] ?? null;
  const given = inputsOf(record, "mask");
  const tool = record.action ?? "";
  const words = COPY.result.masks;
  const facts: Fact[] = [];
  const after = share(made?.share);
  if (made) facts.push({ label: COPY.result.facts.covers, value: typeof made.share === "number" ? COPY.result.share(made.share) : words.unknownShare });
  let said = made ? words.made(after) : COPY.run.said.done(COPY.run.makes.none);
  let before: string | null = null;
  const faint: string[] = [];
  const key: KeyItem[] = [];
  if (family === "shaping" || BEFORE_MAKING.includes(tool)) {
    const was = given[0] ?? null;
    before = was?.id ?? null;
    const wasShare = share(was?.share);
    const setting = settingOf(record);
    if (was) {
      const times = typeof was.share === "number" && was.share > 0 && typeof made?.share === "number" ? (made.share / was.share).toFixed(1) : null;
      facts.push({ label: COPY.result.facts.was, value: times ? `${wasShare} · ${words.times(times)}` : wasShare });
    }
    if (family === "shaping" && setting) facts.push({ label: COPY.result.facts.setting[tool as keyof typeof COPY.result.facts.setting], value: setting });
    if (made && was) {
      said =
        tool === "grow"
          ? words.grew(wasShare, after, setting)
          : tool === "shrink"
            ? words.shrank(wasShare, after, setting)
            : tool === "close"
              ? words.closed(wasShare, after, setting)
              : tool === "plug"
                ? words.plugged(wasShare, after, setting)
                : tool === "feather"
                  ? words.softened(setting, after)
                  : words.changed(tool, wasShare, after);
    }
    key.push("before", tool === "shrink" || tool === "subtract" ? "taken" : "added");
    if (tool === "protect" || tool === "subtract" || tool === "invert") key.push("kept-out");
  } else if (tool === "select") {
    const kept = measured(record, "masks_kept");
    const found = measured(record, "masks_given");
    if (made && kept !== null && found !== null) {
      said = words.select(kept, found, after);
      facts.push({ label: COPY.result.facts.kept, value: `${kept} of ${found} found` });
    }
    // What was found and not kept, drawn faint; nothing when every mask given was kept.
    if (kept === null || found === null || kept < found) faint.push(...given.map((one) => one.id).filter((id) => id !== made?.id));
    key.push("kept", "found");
  } else if (tool === "tighten") {
    const drawn = measured(record, "stroke_area_px");
    const mask = measured(record, "mask_area_px");
    const samples = measured(record, "samples");
    const tightened = measured(record, "samples_tightened");
    if (drawn !== null && mask !== null && samples !== null && tightened !== null) {
      said = words.tighten(COPY.result.px(mask), COPY.result.px(drawn), tightened, samples);
      facts.push({ label: COPY.result.facts.drawn, value: COPY.result.px(drawn) }, { label: COPY.result.facts.tightened, value: `${tightened} of ${samples}` });
    }
    key.push("mask");
  } else key.push("mask");
  return {
    family,
    said,
    facts,
    main: made ? { kind: "save-mask", label: COPY.result.save.mask, of: made.id } : null,
    shows: { before: made?.on ?? pictureOfRecord(record), after: null, mask: made?.id ?? null, maskBefore: before, kind: "mask" },
    faint,
    found: [],
    missing: [],
    key,
    tool,
  };
}
