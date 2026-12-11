// Where pictures go (C1.0, 5; frame D3.5): every place outside this Mac a call may send to,
// with its address, what it may receive, what uses it, and its state: approved, with Revoke;
// named by the config but not approved, with what it would receive and Approve…; and the
// last row, anywhere else, which is never sent anything. A row approved for less than its
// backends ask for says what more, with Approve… beside it. A long address is cut with an ellipsis, and the address itself
// is a button that shows it whole in its cell, so it is read with the keys or a tap and not
// only by hovering (the review of pull request 352, F8).
import { useState } from "preact/hooks";
import { COPY } from "../copy/glossary";
import { Badge } from "./Badge";

export type DataClass = keyof typeof COPY.classes;

export interface Recipient {
  name: string;
  address: string;
  classes: DataClass[];
  usedBy: string;
  approved: boolean;
  /** What the host keys it by, passed to Approve… and Revoke; its name when absent. */
  key?: string;
  /** Its account as the engine prints it, under the address. */
  account?: string | null;
  /**
   * What its backends ask for that it is not approved for. Approved, and asking more:
   * what more, with its Approve…, under what it may receive. Not approved, and asking nothing (no backend
   * sends to it): NOT APPROVED, and no Approve….
   */
  asking?: DataClass[];
}

/** What a recipient may receive, as words: "your pictures · pictures whizbang made". */
export function receives(classes: DataClass[]): string {
  return classes.map((one) => COPY.classes[one].name).join(" · ");
}

function Address({ address, account }: { address: string; account?: string | null }) {
  const [whole, setWhole] = useState(false);
  return (
    <>
      <button type="button" class={whole ? "recipients__whole recipients__whole--open" : "recipients__whole"} aria-expanded={whole} title={COPY.recipients.whole} onClick={() => setWhole(!whole)}>
        {address}
      </button>
      {account ? <span class="recipients__account">{COPY.recipients.account(account)}</span> : null}
    </>
  );
}

export function Recipients({ recipients, onApprove, onRevoke }: { recipients: Recipient[]; onApprove?: (key: string) => void; onRevoke?: (key: string) => void }) {
  const heads = COPY.recipients.heads;
  return (
    <section class="recipients" aria-label={COPY.recipients.title}>
      <header class="recipients__head">
        <h2 class="recipients__title">{COPY.recipients.title}</h2>
        <span class="recipients__said">{COPY.recipients.said}</span>
      </header>
      <table class="recipients__table">
        <thead>
          <tr>
            <th scope="col">{heads.recipient}</th>
            <th scope="col">{heads.address}</th>
            <th scope="col">{heads.receives}</th>
            <th scope="col">{heads.usedBy}</th>
            <th scope="col">{heads.status}</th>
          </tr>
        </thead>
        <tbody>
          {recipients.map((one) => {
            const key = one.key ?? one.name;
            const more = one.approved && one.asking && one.asking.length > 0 ? one.asking : null;
            return (
              <tr class={one.approved && !more ? undefined : "recipients__asking"} key={key}>
                <th scope="row">{one.name}</th>
                <td class="recipients__address">
                  <Address address={one.address} account={one.account} />
                </td>
                <td class="recipients__receives">
                  {one.approved ? receives(one.classes) : one.classes.length > 0 ? COPY.recipients.would(receives(one.classes)) : COPY.recipients.nothing}
                  {more ? (
                    <span class="recipients__more">
                      {COPY.recipients.more(receives(more))}{" "}
                      <button type="button" class="recipients__ask" aria-label={`${COPY.recipients.approve} ${one.name}`} onClick={() => onApprove?.(key)}>
                        {COPY.recipients.approve}
                      </button>
                    </span>
                  ) : null}
                </td>
                <td class="recipients__used">{one.usedBy}</td>
                <td class="recipients__status">
                  {one.approved ? (
                    <>
                      <Badge kind="approved" />
                      <button type="button" class="recipients__revoke" aria-label={`${COPY.recipients.revoke} ${one.name}`} onClick={() => onRevoke?.(key)}>
                        {COPY.recipients.revoke}
                      </button>
                    </>
                  ) : null}
                  {!one.approved && one.asking && one.asking.length === 0 ? <Badge kind="not-approved" /> : null}
                  {!one.approved && (!one.asking || one.asking.length > 0) ? (
                    <button type="button" class="recipients__approve" aria-label={`${COPY.recipients.approve} ${one.name}`} onClick={() => onApprove?.(key)}>
                      {COPY.recipients.approve}
                    </button>
                  ) : null}
                </td>
              </tr>
            );
          })}
          <tr>
            <th scope="row">{COPY.recipients.anywhere}</th>
            <td class="recipients__address">{COPY.recipients.none}</td>
            <td class="recipients__receives">{COPY.recipients.nothing}</td>
            <td class="recipients__used">{COPY.recipients.none}</td>
            <td class="recipients__status">
              <Badge kind="not-approved" />
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}
