// Where pictures go (C1.0, 5; frame D3.5): every place outside this Mac a call may send to,
// with its address, what it may receive, what uses it, and its state: approved, with Revoke;
// named by the config but not approved, with what it would receive and Approve…; and the
// last row, anywhere else, which is never sent anything.
import { COPY } from "../copy/glossary";
import { Badge } from "./Badge";

export type DataClass = keyof typeof COPY.classes;

export interface Recipient {
  name: string;
  address: string;
  classes: DataClass[];
  usedBy: string;
  approved: boolean;
}

/** What a recipient may receive, as words: "your pictures · pictures whizbang made". */
export function receives(classes: DataClass[]): string {
  return classes.map((one) => COPY.classes[one].name).join(" · ");
}

export function Recipients({ recipients, onApprove, onRevoke }: { recipients: Recipient[]; onApprove?: (name: string) => void; onRevoke?: (name: string) => void }) {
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
          {recipients.map((one) => (
            <tr class={one.approved ? undefined : "recipients__asking"} key={one.name}>
              <th scope="row">{one.name}</th>
              <td class="recipients__address" title={one.address}>
                {one.address}
              </td>
              <td class="recipients__receives">{one.approved ? receives(one.classes) : COPY.recipients.would(receives(one.classes))}</td>
              <td class="recipients__used">{one.usedBy}</td>
              <td class="recipients__status">
                {one.approved ? (
                  <>
                    <Badge kind="approved" />
                    <button type="button" class="recipients__revoke" aria-label={`${COPY.recipients.revoke} ${one.name}`} onClick={() => onRevoke?.(one.name)}>
                      {COPY.recipients.revoke}
                    </button>
                  </>
                ) : (
                  <button type="button" class="recipients__approve" aria-label={`${COPY.recipients.approve} ${one.name}`} onClick={() => onApprove?.(one.name)}>
                    {COPY.recipients.approve}
                  </button>
                )}
              </td>
            </tr>
          ))}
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
