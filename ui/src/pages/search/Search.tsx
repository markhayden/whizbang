// Search, open over any page (frame D6.1; ⌘K or the top bar's Search): one field, then the
// tools, the tasks, the examples and the pictures it finds, each kind its own lane and look,
// always in that order. ↑ and ↓ move through every row, ↵ opens the one marked, Esc or a
// press outside shuts it. A tool opens its page, a task its form, a picture Home with it
// picked; an example opens as a draft of its task, after asking when that task has a draft
// not yet run. It asks the host for the examples and the library's pictures once it opens.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { ApiError, type Client } from "../../api/client";
import { draftOf, localStore, saveDraft } from "../../api/drafts";
import { draftOfExample, listExamples, openExample, type Example } from "../../api/examples";
import { listLibrary, type LibraryPicture } from "../../api/library";
import type { Hello } from "../../api/types";
import { COPY } from "../../copy/glossary";
import { hrefOf } from "../../shell/routes";
import { find, type FoundRow, type Lane } from "./found";
import "./search.css";

/** How many of the library's pictures search looks through. */
export const SEARCHED_PICTURES = 48;

export interface SearchProps {
  hello: Hello | null;
  client: Client;
  onClose: () => void;
  go: (hash: string) => void;
}

export function Search({ hello, client, onClose, go }: SearchProps) {
  const [query, setQuery] = useState("");
  const [marked, setMarked] = useState(0);
  const [examples, setExamples] = useState<Example[]>([]);
  const [pictures, setPictures] = useState<LibraryPicture[]>([]);
  const [asking, setAsking] = useState<Example | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    field.current?.focus();
    let live = true;
    listExamples(client).then(
      (listed) => live && setExamples(listed),
      () => undefined,
    );
    // Search lists Home's library, whatever door gave each picture.
    listLibrary(client, "all", undefined, SEARCHED_PICTURES).then(
      (page) => live && setPictures(page.pictures),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [client]);

  const found = useMemo(() => find({ hello, examples, pictures }, query), [hello, examples, pictures, query]);
  const at = Math.min(marked, Math.max(0, found.rows.length - 1));

  const startExample = (example: Example, sure = false) => {
    const store = localStore();
    if (!sure && draftOf(store, example.task)) {
      setAsking(example);
      return;
    }
    setProblem(null);
    openExample(client, example.id).then(
      (opened) => {
        const draft = draftOfExample(opened, Date.now());
        saveDraft(store, draft);
        onClose();
        go(hrefOf({ name: "kit", kit: draft.kit || "tools", task: draft.task }));
      },
      (error: unknown) => setProblem(error instanceof ApiError ? error.message : String(error)),
    );
  };
  const open = (row: FoundRow) => {
    if (row.example) {
      startExample(row.example);
      return;
    }
    if (!row.href) return;
    onClose();
    go(row.href);
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setMarked(Math.min(found.rows.length - 1, at + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setMarked(Math.max(0, at - 1));
    } else if (event.key === "Enter") {
      const row = found.rows[at];
      if (row) {
        event.preventDefault();
        open(row);
      }
    }
  };

  const markedKey = found.rows[at]?.key;
  const laneWords = COPY.searchPage.lanes;
  return (
    <div class="search-scrim" onClick={onClose}>
      <div class="search-palette" role="dialog" aria-modal="true" aria-label={COPY.search} onClick={(event) => event.stopPropagation()} onKeyDown={onKey}>
        <div class="search-palette__query">
          <input
            ref={field}
            class="search-palette__input"
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls="search-found"
            aria-activedescendant={markedKey ? idOf(markedKey) : undefined}
            aria-label={COPY.searchPage.label}
            placeholder={COPY.searchPage.label}
            value={query}
            onInput={(event) => {
              setQuery((event.currentTarget as HTMLInputElement).value);
              setMarked(0);
              setAsking(null);
            }}
          />
          <span class="search-palette__esc">{COPY.found.esc}</span>
        </div>
        <div class="search-palette__found" id="search-found" role="listbox" aria-label={COPY.searchPage.found}>
          {found.lanes.map((lane) => (
            <div class={`search-lane search-lane--${lane.lane}`} role="group" aria-label={`${laneWords[lane.lane].title} · ${lane.count}`} key={lane.lane}>
              <div class="search-lane__head" aria-hidden="true">
                <span>{`${laneWords[lane.lane].title.toUpperCase()} · ${lane.count}`}</span>
                {lane.rows.length ? <span>{laneWords[lane.lane].aside}</span> : <span class="search-lane__none">{COPY.searchPage.none(lane.lane, query)}</span>}
              </div>
              {lane.rows.map((row) => (
                <Row key={row.key} row={row} lane={lane.lane} marked={row.key === markedKey} onOpen={() => open(row)} />
              ))}
            </div>
          ))}
        </div>
        {asking ? (
          <div class="search-palette__ask" role="alert">
            <span>{COPY.example.replace(asking.title ?? asking.task)}</span>
            <button type="button" class="search-palette__button search-palette__button--main" onClick={() => startExample(asking, true)}>
              {COPY.example.replaceDraft}
            </button>
            <button
              type="button"
              class="search-palette__button"
              onClick={() => {
                onClose();
                go(hrefOf({ name: "kit", kit: asking.kit || "tools", task: asking.task }));
              }}
            >
              {COPY.example.openDraft}
            </button>
          </div>
        ) : problem ? (
          <p class="search-palette__problem" role="alert">
            {problem}
          </p>
        ) : (
          <div class="search-palette__foot" aria-hidden="true">
            <span>{COPY.searchPage.move}</span>
            <span>{COPY.searchPage.open}</span>
            <span>{COPY.searchPage.order}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** A row's element id, for the field's active descendant. */
function idOf(key: string): string {
  return `found-${key.replace(/[^A-Za-z0-9_-]/g, "_")}`;
}

function Row({ row, lane, marked, onOpen }: { row: FoundRow; lane: Lane; marked: boolean; onOpen: () => void }) {
  const tag =
    lane === "tools" ? (
      <span class="search-row__code">{row.tag}</span>
    ) : lane === "pictures" ? null : (
      <span class={`search-row__tag${row.tone ? ` search-row__tag--${row.tone}` : ""}`}>{row.tag}</span>
    );
  return (
    <div
      id={idOf(row.key)}
      class={`search-row${marked ? " search-row--marked" : ""}`}
      role="option"
      aria-selected={marked ? "true" : "false"}
      onClick={(event) => {
        event.preventDefault();
        onOpen();
      }}
    >
      <span class="search-row__lead">{tag}</span>
      <span class="search-row__words">
        <span class="search-row__title">{row.title}</span>
        {row.line ? <span class="search-row__line">{` · ${row.line}`}</span> : null}
      </span>
      {marked ? (
        <span class="search-row__enter" aria-hidden="true">
          ↵
        </span>
      ) : null}
    </div>
  );
}
