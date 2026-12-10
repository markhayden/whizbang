// Picking from the library (frame D6.2, section 3; O1-13, O1-19; plan mU, task B2b): a wide
// popover over the canvas, not the narrow form column. It lists Home's library (api/library:
// every picture the store holds, whatever door gave it, a page at a time), each tile with its
// name, and a picture already in another field of this form says which. Picked, it fills the
// field and shuts.
import { useEffect, useState } from "preact/hooks";
import { ApiError, artifactPath, IDENTITY, type Client } from "../../../api/client";
import { LIBRARY_PAGE, asPicture, listLibrary, shownName, tileLine, type LibraryPicture } from "../../../api/library";
import type { Picture } from "../../../api/types";
import { COPY } from "../../../copy/glossary";

export interface LibraryAsk {
  /** The field's label: "Pick the Picture". */
  label: string;
  /** The picture the field holds now, if any: its tile is marked. */
  current?: string;
  /** Where else in the form each picture is given, by its identity. */
  usedIn: (id: string) => string[];
  onPick: (picture: Picture) => void;
  onClose: () => void;
}

function Tile({ client, picture, used, picked, onPick }: { client: Client; picture: LibraryPicture; used: string[]; picked: boolean; onPick: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!IDENTITY.test(picture.id)) return;
    const controller = new AbortController();
    client.blobUrl(artifactPath(picture.id, 192), controller.signal).then(setSrc, () => setSrc(null));
    return () => controller.abort();
  }, [client, picture.id]);
  const name = shownName(picture);
  return (
    <li class="library-pick__item">
      <button type="button" class={`library-pick__tile${used.length > 0 ? " library-pick__tile--used" : ""}${picked ? " library-pick__tile--picked" : ""}`} title={name} aria-pressed={picked} onClick={onPick}>
        <span class="library-pick__picture">{src ? <img src={src} alt="" /> : null}</span>
        <span class="library-pick__name">{name}</span>
      </button>
      {used.length > 0 ? <span class="library-pick__used">{COPY.inputs.library.inField(used.join(", "))}</span> : <span class="library-pick__line">{tileLine(picture)}</span>}
    </li>
  );
}

export function Library({ client, ask }: { client: Client; ask: LibraryAsk }) {
  const [pictures, setPictures] = useState<LibraryPicture[] | null>(null);
  const [count, setCount] = useState(0);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const words = COPY.inputs.library;
  const read = (after?: string) =>
    listLibrary(client, "all", after, LIBRARY_PAGE).then(
      (page) => {
        setPictures((now) => {
          const kept = after ? (now ?? []) : [];
          return [...kept, ...page.pictures.filter((one) => !kept.some((seen) => seen.id === one.id))];
        });
        setMore(page.more);
        setCount(page.counts.all);
      },
      (error: unknown) => setFailed(error instanceof ApiError ? error.message : String(error)),
    );
  // Read fresh each time it opens.
  useEffect(() => {
    void read();
  }, [client]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") ask.onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ask]);
  const wanted = find.trim().toLowerCase();
  const shown = (pictures ?? []).filter((one) => wanted === "" || shownName(one).toLowerCase().includes(wanted));
  return (
    <section class="library-pick" role="region" aria-label={words.title(ask.label)}>
      <header class="library-pick__head">
        <h2 class="library-pick__title">
          {words.title(ask.label)}
          <span class="library-pick__count">{` · ${words.count(count)}`}</span>
        </h2>
        <input class="library-pick__find" type="search" placeholder={words.find} aria-label={words.find} value={find} onInput={(event) => setFind((event.currentTarget as HTMLInputElement).value)} />
        <button type="button" class="pick-link" onClick={ask.onClose}>
          {words.close}
        </button>
      </header>
      {failed ? (
        <p class="task-field__error library-pick__said" role="alert">
          {words.failed(failed)}
        </p>
      ) : pictures !== null && pictures.length === 0 ? (
        <p class="library-pick__said">{words.empty}</p>
      ) : (
        <ul class="library-pick__tiles">
          {shown.map((picture) => (
            <Tile key={picture.id} client={client} picture={picture} used={ask.usedIn(picture.id)} picked={picture.id === ask.current} onPick={() => ask.onPick(asPicture(picture))} />
          ))}
        </ul>
      )}
      {more ? (
        <button type="button" class="pick-link library-pick__more" onClick={() => void read(pictures?.[pictures.length - 1]?.id)}>
          {words.more}
        </button>
      ) : null}
    </section>
  );
}
