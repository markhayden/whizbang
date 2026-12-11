// The allowance (frames D3.5 and D6.3): the row with what is spent since the last reset, what
// is left of the allowance over a bar, the cap of one call (read-only: it is the config's),
// and Change the allowance, whose dialog starts a new count once the amount and the word
// reset are typed (`POST /api/spend/reset`, the same as `whizbang spend reset`). The row is
// D3.5's half of the old unit group status · ProgressBar/SpendMeter/AllowanceBar/CostTable,
// which task B3 retires with its own half.
import { useRef, useState } from "preact/hooks";
import type { Client } from "../../api/client";
import { useModal } from "../../components/modal";
import { COPY } from "../../copy/glossary";
import { dollars, percent } from "../../format";
import { dayOf, isAllowance, resetAllowance, type Spend } from "./catalogue";

const spentOf = (spend: Spend) => spend.counted?.sum?.usd ?? 0;

export function AllowanceRow({ spend, onChange }: { spend: Spend | null; onChange?: () => void }) {
  const words = COPY.models.allowance;
  const has = spend !== null && typeof spend.allowance === "number";
  const spent = spend ? spentOf(spend) : 0;
  const counted = `${spend?.counted?.exactly === false ? `${words.atLeast} ` : ""}${dollars(spent)}`;
  const allowance = has ? spend!.allowance! : 0;
  const share = allowance > 0 ? spent / allowance : 1;
  return (
    <section class="allowance-row" aria-labelledby="allowance-title">
      <div class="allowance-row__words">
        <h2 id="allowance-title" class="allowance-row__title">
          {words.title}
        </h2>
        <span class="allowance-row__said">{words.said}</span>
      </div>
      <div class="allowance-row__meter">
        {has ? (
          <>
            <div class="allowance-row__figures">
              <span class="allowance-row__spent">{spend!.since_ms ? words.spentSince(counted, dayOf(spend!.since_ms)) : words.spentHere(counted)}</span>
              <span class="allowance-row__left">{words.left(dollars(Math.max(0, spend!.left)), dollars(allowance))}</span>
            </div>
            <div class="allowance-row__track" role="meter" aria-label={words.used} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(share)}>
              <span class="allowance-row__fill" style={{ width: `${percent(share)}%` }} />
            </div>
          </>
        ) : (
          <span class="allowance-row__said">{spend ? words.none : words.reading}</span>
        )}
      </div>
      <span class="allowance-row__cap" title={spend?.config ? words.capFrom(spend.config) : words.capSet}>
        <span class="allowance-row__cap-label">{words.perRun}</span>
        <span class="allowance-row__cap-value">{typeof spend?.call_cap === "number" ? dollars(spend.call_cap) : words.noCap}</span>
      </span>
      <button type="button" class="button button--second allowance-row__change" onClick={onChange}>
        {words.change}
      </button>
    </section>
  );
}

/** Change the allowance (D6.3): the amount and the word reset, then a new count. */
export function AllowanceDialog({ client, spend, onClose, onDone }: { client: Client; spend: Spend | null; onClose: () => void; onDone: (said: string) => void }) {
  const words = COPY.models.allowance;
  const [amount, setAmount] = useState("");
  const [word, setWord] = useState("");
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  useModal(root, sending ? undefined : onClose, true, "#allowance-amount");
  const ready = isAllowance(amount) && word === "reset";
  const why = !isAllowance(amount) ? words.needAmount : word !== "reset" ? words.needWord : null;
  const send = () => {
    if (!ready || sending) return;
    setSending(true);
    resetAllowance(client, amount, word).then(
      (opened) => {
        setSending(false);
        onDone(words.done(dollars(opened.allowance)));
      },
      (error: unknown) => {
        setSending(false);
        setRefused(error instanceof Error ? error.message : String(error));
      },
    );
  };
  return (
    <div class="models-scrim">
      <section ref={root} class="allowance-dialog" role="dialog" aria-modal="true" aria-labelledby="allowance-dialog-title" tabIndex={-1}>
        <h2 id="allowance-dialog-title" class="allowance-dialog__title">
          {words.change}
        </h2>
        <p class="allowance-dialog__said">{words.dialogSaid(dollars(spend ? spentOf(spend) : 0))}</p>
        <label class="allowance-dialog__field" for="allowance-amount">
          {words.amount}
        </label>
        <span class="allowance-dialog__money">
          <span aria-hidden="true">$</span>
          <input id="allowance-amount" class="allowance-dialog__input" inputMode="decimal" autoComplete="off" maxLength={24} value={amount} disabled={sending} onInput={(event) => setAmount(event.currentTarget.value)} />
        </span>
        <label class="allowance-dialog__field" for="allowance-word">
          {words.word}
        </label>
        <input id="allowance-word" class="allowance-dialog__input allowance-dialog__input--word" autoComplete="off" maxLength={16} value={word} disabled={sending} onInput={(event) => setWord(event.currentTarget.value)} />
        <p class={refused ? "allowance-dialog__why allowance-dialog__why--refused" : "allowance-dialog__why"} role={refused ? "alert" : undefined}>
          {refused ?? why ?? ""}
        </p>
        <div class="allowance-dialog__buttons">
          <button type="button" class="button button--second" disabled={sending} onClick={onClose}>
            {words.cancel}
          </button>
          <button type="button" class="button button--main allowance-dialog__start" disabled={!ready || sending} onClick={send}>
            {sending ? words.starting : words.start(isAllowance(amount) ? dollars(Number(amount)) : "…")}
          </button>
        </div>
      </section>
    </div>
  );
}
