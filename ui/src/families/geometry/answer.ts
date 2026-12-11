// Geometry and views (plan mU, task B4b; frames D1.8 and D2.1, D1.8's rules): cut, put,
// window, unwindow, carry, view and resize. None changes a pixel's colour. The page opens on
// Where: the whole picture, not dimmed, with the part as a dashed outline and its size (no
// handles: the tool chose it); the second view is the part itself, unstretched. Sizes come
// from the cut's plan (H1's data route) and the record's resolved arguments; a view on a
// panorama is drawn from its facing, tilt and field, which the record holds as numbers.
import type { RunRecordView } from "../../api/resume";
import { figure } from "../../components/chart/chart";
import { COPY } from "../../copy/glossary";
import { inputsOf, numberArgument, outputsOf, type Answer, type Fact, type Main, type Pane } from "../family";

/** A plan as the data route gives it (`play_data::plan_json`). */
export interface PlanData {
  type: "plan";
  strip: number;
  left_span: [number, number];
  right_span: [number, number];
  on: { image: string; width: number; height: number; projection: string };
}

export interface GeometryRead {
  plan?: PlanData | null;
}

/** The cut's two strips on the panorama: its last columns and its first. */
export function stripsOf(plan: PlanData): Array<{ left: number; top: number; right: number; bottom: number }> {
  return [plan.left_span, plan.right_span].map(([left, right]) => ({ left, top: 0, right, bottom: plan.on.height }));
}

export function geometryAnswer(record: RunRecordView, read: GeometryRead = {}): Answer {
  const action = record.action ?? "";
  const words = COPY.result.geometry;
  const whole = inputsOf(record, "image")[0]?.id ?? null;
  const made = outputsOf(record, "image");
  const views: Pane[] = [];
  const facts: Fact[] = [];
  let said = "";
  let main: Main | null = made[0] ? { kind: "save-picture", label: COPY.result.save.picture, of: made[0].id } : null;
  let shows: Answer["shows"] = { before: null, after: null, mask: null, maskBefore: null, kind: "other" };
  if (action === "cut") {
    if (whole && read.plan) views.push({ id: "where", label: COPY.result.views.where, kind: "where", picture: whole, part: { kind: "boxes", boxes: stripsOf(read.plan) }, legend: words.whereKey });
    if (made[0]) views.push({ id: "canvas", label: COPY.result.views.canvas, kind: "picture", of: made[0].id });
    if (read.plan) {
      said = words.cut(read.plan.strip, read.plan.strip * 2, read.plan.on.height);
      facts.push({ label: words.strip, value: COPY.result.px(read.plan.strip) }, { label: words.canvasSize, value: COPY.result.places.size(read.plan.strip * 2, read.plan.on.height) });
    }
    main = made[0] ? { kind: "save-picture", label: words.saveCrop, of: made[0].id } : null;
  } else if (action === "put" || action === "unwindow") {
    const after = made[0]?.id ?? null;
    shows = { before: whole, after: after === whole ? null : after, mask: null, maskBefore: null, kind: "picture" };
    said = after === whole ? words.putSame : action === "put" ? words.put : words.unwindow;
  } else if (action === "view") {
    const facing = numberArgument(record, "yaw");
    const tilt = numberArgument(record, "pitch");
    const field = numberArgument(record, "fov");
    if (whole && facing !== null && tilt !== null && field !== null) {
      views.push({ id: "where", label: COPY.result.views.where, kind: "where", picture: whole, part: { kind: "look", facing, tilt, field }, legend: words.lookKey });
      said = words.look(figure(facing), figure(tilt), figure(field));
      facts.push({ label: words.facing, value: words.degrees(figure(facing)) }, { label: words.tilt, value: words.degrees(figure(tilt)) }, { label: words.field, value: words.degrees(figure(field)) });
    } else said = words.view(made.length);
    made.forEach((one, index) => views.push({ id: `view-${index}`, label: made.length > 1 ? COPY.result.outputs.numbered(COPY.result.views.view, index + 1) : COPY.result.views.view, kind: "picture", of: one.id }));
    main = made[0] ? { kind: "save-picture", label: words.saveView, of: made[0].id } : null;
  } else if (action === "carry") {
    const masks = outputsOf(record, "mask");
    said = words.carried(masks.length);
    // Where the crop sits on the picture (O1-59): its corner, as the record's arguments hold it.
    const crop = inputsOf(record, "image").find((one) => one.port === "crop")?.id;
    const picture = inputsOf(record, "image").find((one) => one.port === "image")?.id;
    const left = numberArgument(record, "left");
    const top = numberArgument(record, "top");
    if (crop && picture && left !== null && top !== null) views.push({ id: "where", label: COPY.result.views.where, kind: "where", picture, part: { kind: "crop", crop, left, top }, legend: words.whereKey });
    if (masks[0]) shows = { before: masks[0].on ?? whole, after: null, mask: masks[0].id, maskBefore: null, kind: "mask" };
    main = masks[0] ? { kind: "save-mask", label: COPY.result.save.mask, of: masks[0].id } : null;
  } else {
    // window and resize: the part itself, and the picture it came from.
    if (made[0]) views.push({ id: "part", label: action === "window" ? words.crop : COPY.result.views.after, kind: "picture", of: made[0].id });
    if (whole) views.push({ id: "whole", label: COPY.result.views.before, kind: "picture", of: whole });
    said = action === "window" ? words.windowed : words.resizedOnly;
    if (action === "window") main = made[0] ? { kind: "save-picture", label: words.saveCrop, of: made[0].id } : null;
  }
  return { family: "geometry", said, facts, main, shows, faint: [], found: [], missing: [], key: [], tool: action, views };
}
