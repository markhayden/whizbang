// Where pictures went (C1.0, 7; frame D3.4): for one run, each place its pictures were worked
// on: this Mac, with what stayed here; and each recipient, with what it was sent and that it
// was approved to receive it.
import { COPY } from "../copy/glossary";

export interface Went {
  /** A recipient's name; none for this Mac. */
  recipient?: string;
  /** The tools that ran there: "find, shape". */
  tools: string;
  /** What ran or what was sent: "SAM 3 and the mask tools", "the picture and the mask". */
  what: string;
}

export function PicturesWent({ places }: { places: Went[] }) {
  return (
    <section class="went" aria-label={COPY.went.title}>
      <h3 class="board-caption">{COPY.went.title}</h3>
      <ul class="went__list">
        {places.map((place) => (
          <li class="went__row" key={place.recipient ?? ""}>
            <span class="went__where">
              {place.recipient ?? COPY.went.here} <span class="went__tools">· {place.tools}</span>
            </span>
            <span class="went__what">{place.recipient ? `${place.what} · ${COPY.went.approved}` : place.what}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
