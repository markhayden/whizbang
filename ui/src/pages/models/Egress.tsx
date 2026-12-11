// Where pictures go on Models (frames D3.5 and D3.5b; owner decision O1-92): the config's
// recipients as the table shows them, and the dialog that approves or revokes one. The dialog
// is made from the host's review (`POST /api/egress/review`, by the key the list gave): the
// recipient whole as the host shows it (its origin, its account cut as the engine prints it,
// where it forwards), the classes the approval sets, the runs going, which a change never
// cancels; its confirmation sends the review's id alone. A refusal is said in the host's own
// words; one that says the config changed shuts the dialog, and the recipient is picked
// again from the list read again (src/pages/models/Models.tsx).
import { ApproveDialog } from "../../components/ApproveDialog";
import type { Recipient } from "../../components/Recipients";
import { COPY } from "../../copy/glossary";
import { asking, nameOf, wanted, type Going, type Review, type Row, type Sender } from "../../api/egress";

const words = COPY.models.egress;

export function usedByOf(senders: Sender[]): string {
  return senders.length === 0 ? words.named : senders.map((sender) => words.usedBy(sender.capability, sender.backend)).join(", ");
}

/** The table's rows: what each may receive (approved), or would (asked for), and what more it asks. */
export function recipientsOf(rows: Row[]): Recipient[] {
  return rows.map((row) => ({
    key: row.key,
    name: nameOf(row),
    address: row.origin,
    account: row.account,
    classes: row.approved.length > 0 ? row.approved : wanted(row),
    usedBy: usedByOf(row.senders),
    approved: row.approved.length > 0,
    asking: asking(row),
  }));
}

function goingWords(going: Going[]): string {
  return going.map((one) => (one.action ? `${one.action} ${one.run}` : one.run)).join(", ");
}

/** A dialog open on one recipient: the review the host gave, or why it gave none. */
export interface Asked {
  change: "approve" | "revoke";
  key: string;
  row: Row;
  review: Review | null;
  problem?: string;
  busy: boolean;
}

export function EgressDialog({ asked, file, onCancel, onConfirm }: { asked: Asked; file: string; onCancel: () => void; onConfirm: () => void }) {
  const { change, row, review } = asked;
  const shown = review?.recipient ?? row;
  const name = nameOf({ table: review?.table ?? row.table, origin: shown.origin });
  const senders = review?.senders ?? row.senders;
  const forwards = shown.upstreams.length > 0 ? shown.upstreams.join(", ") : words.nothingElse;
  const facts = [
    { label: words.account, value: shown.account ?? words.noAccount },
    { label: words.forwards, value: review?.replaces ? `${forwards} · ${words.replaces((review.table?.upstreams ?? []).join(", "))}` : forwards },
  ];
  const going = review?.going ?? [];
  const revoke = change === "revoke";
  const classes = revoke ? row.approved : (review?.classes ?? wanted(row));
  const said = revoke
    ? words.revokeSaid(name)
    : words.said(senders.length > 0 ? senders.map((sender) => words.sender(sender.capability, sender.backend)).join(", ") : words.named, name);
  return (
    <div class="models-scrim">
      <ApproveDialog
        modal
        recipient={name}
        title={revoke ? words.revokeTitle(name) : undefined}
        confirm={revoke ? words.revoke(name) : undefined}
        said={said}
        address={shown.origin}
        usedBy={usedByOf(senders)}
        facts={facts}
        classes={classes.map((one) => ({ name: one, on: !revoke }))}
        note={revoke ? words.revokeSets : words.sets}
        going={going.length > 0 ? (revoke ? words.revokeGoing(goingWords(going)) : words.going(goingWords(going))) : revoke ? words.revokeNone : words.none}
        file={file}
        problem={asked.problem}
        busy={asked.busy || !review || Boolean(asked.problem)}
        onCancel={onCancel}
        onApprove={onConfirm}
      />
    </div>
  );
}
