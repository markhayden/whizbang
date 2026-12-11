// A draft opened from a saved example (frame D3b.1; plan mU, task B9b): which example it came
// from, that nothing has run, and each choice it made that this config does not offer now,
// with why and what the draft uses instead. The task form puts it above the draft.
import type { FromExample as From } from "./examples";
import { fellBackWords } from "./examples";
import { COPY } from "../../copy/glossary";

export function FromExample({ example }: { example: From }) {
  return (
    <div class="from-example" role="note">
      <span class="from-example__words">{COPY.examples.from(example.name)}</span>
      {example.fellBack.map((one) => (
        <p class="from-example__fell" key={`${one.argument}-${one.value}`}>
          {fellBackWords(one)}
        </p>
      ))}
    </div>
  );
}
