// A row of Models (frames D3.5 and D6.3; replaces ui/src/components/ModelRow.tsx): a model on
// this Mac or a backend in the cloud, what it does, its size or its price, its state as a
// tag (a cloud backend's beside its recipient's approval when that is not whole), and the one
// action that state offers: Get, Cancel with the install's progress, Remove, Approve… or How
// to add. A key is never shown: KEY SET or NO KEY says all there is.
// What opens under the row (Remove's confirmation, a refusal) comes as `below`.
import type { ComponentChildren } from "preact";
import { COPY } from "../../copy/glossary";
import { bytes, percent } from "../../format";
import { progressWords, type Approval, type ModelState } from "./catalogue";

export interface ModelRowProps {
  name: string;
  /** What it does, or its price: "finds things you name", "judge · at most $0.002 a request". */
  line: string;
  /** Its size on disk, for a model. */
  size?: number;
  state: ModelState;
  /**
   * A cloud backend's recipient when it is not approved for all the backend sends: its tag
   * beside the key's, which then never shows in the pass colour (READY is left out: nothing
   * about it is ready), and Approve… when it is approved for none or for part.
   */
  approval?: Exclude<Approval, "all" | "local">;
  /** The row the page was opened on (`#/models?backend=…`). */
  focused?: boolean;
  onGet?: () => void;
  onCancel?: () => void;
  onRemove?: () => void;
  onApprove?: () => void;
  onHowToAdd?: () => void;
  below?: ComponentChildren;
}

const TAGS: Partial<Record<ModelState["kind"], { words: string; tone: string }>> = {
  ready: { words: COPY.models.state.ready, tone: "pass" },
  "key-set": { words: COPY.models.state.keySet, tone: "pass" },
  "no-key": { words: COPY.models.state.noKey, tone: "brass" },
  damaged: { words: COPY.models.state.damaged, tone: "lacquer" },
  "not-set-up": { words: COPY.models.state.notSetUp, tone: "muted" },
};

const APPROVAL: Record<NonNullable<ModelRowProps["approval"]>, { words: string; tone: string }> = {
  none: { words: COPY.models.state.notApproved, tone: "muted" },
  part: { words: COPY.models.state.inPart, tone: "brass" },
  checking: { words: COPY.models.state.checking, tone: "muted" },
  unknown: { words: COPY.models.state.unknown, tone: "muted" },
};

export function ModelRow(props: ModelRowProps) {
  const { state, approval } = props;
  const keyTag = approval && state.kind === "ready" ? undefined : TAGS[state.kind];
  const tag = keyTag && approval && keyTag.tone === "pass" ? { ...keyTag, tone: "muted" } : keyTag;
  const approvalTag = approval ? APPROVAL[approval] : undefined;
  const words = COPY.models;
  const share = state.kind === "installing" && state.of > 0 ? state.done / state.of : 0;
  return (
    <div class={props.focused ? "model-row model-row--focused" : "model-row"} tabIndex={props.focused ? -1 : undefined} data-name={props.name}>
      <div class="model-row__main">
        <span class="model-row__text">
          <span class="model-row__name">{props.name}</span>
          <span class="model-row__line">{props.line}</span>
          {state.kind === "installing" ? (
            <span class="model-row__progress">
              <span class="model-row__bar" role="progressbar" aria-label={`${props.name} ${words.installing}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(share)}>
                <span class="model-row__fill" style={{ width: `${percent(share)}%` }} />
              </span>
              <span class="model-row__figures">{progressWords(state)}</span>
            </span>
          ) : null}
        </span>
        {props.size !== undefined ? <span class="model-row__size">{bytes(props.size)}</span> : null}
        <span class="model-row__end">
          {tag ? <span class={`model-tag model-tag--${tag.tone}`}>{tag.words}</span> : null}
          {approvalTag ? <span class={`model-tag model-tag--${approvalTag.tone}`}>{approvalTag.words}</span> : null}
          {state.kind === "get" && props.onGet ? (
            <button type="button" class="button button--second model-row__button" onClick={props.onGet}>
              {words.get}
            </button>
          ) : null}
          {state.kind === "installing" && props.onCancel ? (
            <button type="button" class="button button--second model-row__button" onClick={props.onCancel}>
              {words.cancel}
            </button>
          ) : null}
          {(state.kind === "ready" || state.kind === "damaged") && props.onRemove ? (
            <button type="button" class="model-row__link" onClick={props.onRemove}>
              {words.remove}
            </button>
          ) : null}
          {(approval === "none" || approval === "part") && props.onApprove ? (
            <button type="button" class="recipients__approve" aria-label={`${COPY.recipients.approve} ${props.name}`} onClick={props.onApprove}>
              {COPY.recipients.approve}
            </button>
          ) : null}
          {(state.kind === "no-key" || state.kind === "not-set-up") && props.onHowToAdd ? (
            <button type="button" class="model-row__link" onClick={props.onHowToAdd}>
              {words.howTo}
            </button>
          ) : null}
        </span>
      </div>
      {props.below}
    </div>
  );
}
