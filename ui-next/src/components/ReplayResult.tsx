// What a replay of one run said (C1.0, 7; frame D3.8): reproduced, with how it ran and what
// matched; or refused before it started, with why, and that nothing ran.
import { COPY } from "../copy/glossary";

export interface ReplayResultProps {
  kind: "reproduced" | "refused";
  /** "offline · 2.5 s · $0.00"; a refusal says it was said before it started. */
  facts?: string;
  said: string;
}

export function ReplayResult({ kind, facts, said }: ReplayResultProps) {
  return (
    <section class={`replay replay--${kind}`} role={kind === "refused" ? "alert" : "status"}>
      <div class="replay__head">
        <h3 class="replay__title">{kind === "reproduced" ? COPY.replay.reproduced : COPY.replay.refused}</h3>
        <span class="replay__facts">{kind === "refused" ? COPY.replay.before : facts}</span>
      </div>
      <p class="replay__said">{said}</p>
    </section>
  );
}
