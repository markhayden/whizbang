// A sent draft's first line (frame D6.2, "6 · Sent draft"): where the draft came from, the
// sending task in its kit's tone and when, with the way back to the run it came from. The
// task form (tasks B2b, B3) puts it above a draft that Send to or Run again opened.
import { COPY } from "../copy/glossary";
import type { Tone } from "./kitTone";

export interface SentFromProps {
  /** The sending run's task, by its title. */
  task: string;
  /** When it was sent: "25 min ago". */
  when: string;
  tone: Tone;
  onBack: () => void;
}

export function SentFrom({ task, when, tone, onBack }: SentFromProps) {
  return (
    <div class="sent-from">
      <span class={`sent-from__tone tone--${tone}`} />
      <span class="sent-from__words">{COPY.sentFrom.from(task, when)}</span>
      <button type="button" class="sent-from__back" onClick={onBack}>
        {COPY.sentFrom.back}
      </button>
    </div>
  );
}
