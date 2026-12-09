// The store's pictures, as Home's library lists them (plan mU, task B6; frame D3.1's
// Pictures): every picture the store holds, whatever door gave it, a page at a time under
// one chip, and one picture's card with the runs that took it. Carried from ui/src/saved.ts
// (plan m7, task U1, item 3). Every text in an answer was escaped by the host; the page puts
// it in as text. A field's library (task B2b) reads the same module.
import { COPY } from "../copy/glossary";
import { middle } from "../format";
import { IDENTITY, type Client } from "./client";
import type { Picture } from "./types";

/** Which pictures the library shows: its chips, as the host's `show` takes them. */
export type Show = "all" | "named" | "inputs" | "imported";

export const SHOWS: ReadonlyArray<{ value: Show; label: string }> = [
  { value: "all", label: COPY.library.all },
  { value: "named", label: COPY.library.named },
  { value: "inputs", label: COPY.library.inputs },
  { value: "imported", label: COPY.library.imported },
];

/** A picture of the library, as `GET /api/library` lists it. */
export interface LibraryPicture {
  id: string;
  /** The name a person gave it in the playground, or none. */
  name: string | null;
  runs: number;
  imported: boolean;
  first_ms?: number | null;
  last_ms?: number;
}

export interface LibraryPage {
  pictures: LibraryPicture[];
  more: boolean;
  counts: Record<Show, number>;
}

/** The most pictures Home asks for at once. */
export const LIBRARY_PAGE = 24;

export async function listLibrary(client: Client, show: Show, after?: string, limit = LIBRARY_PAGE): Promise<LibraryPage> {
  const from = after ? `&after=${encodeURIComponent(after)}` : "";
  const answer = await client.request<Partial<LibraryPage> | undefined>("GET", `/api/library?show=${show}&limit=${limit}${from}`);
  return {
    pictures: Array.isArray(answer?.pictures) ? answer.pictures : [],
    more: answer?.more === true,
    counts: { all: 0, named: 0, inputs: 0, imported: 0, ...(answer?.counts ?? {}) },
  };
}

/** One picture's card: its size, its bytes, and the runs that took it. */
export interface LibraryCard extends LibraryPicture {
  width?: number | null;
  height?: number | null;
  bytes?: number;
  runs_list: Array<{ run: string; at_ms: number; action: string; title?: string | null; outcome: string }>;
}

export function fetchCard(client: Client, id: string): Promise<LibraryCard> {
  // An identity is sent as it is: its colon is a character a path holds, and the host
  // reads the path as sent.
  const path = IDENTITY.test(id) ? id : encodeURIComponent(id);
  return client.request<LibraryCard>("GET", `/api/library/${path}`);
}

/** A picture's name as the library shows it: the name a person gave, or its identity, shortened. */
export function shownName(picture: Pick<LibraryPicture, "id" | "name">): string {
  return picture.name ?? middle(picture.id, 20);
}

/** What a tile says under its name: its count of runs, or that it was imported. */
export function tileLine(picture: LibraryPicture): string {
  if (picture.runs > 0) return COPY.library.runs(picture.runs);
  return picture.imported ? COPY.library.notRun : COPY.library.importedOnly;
}

/** A library picture as the rest of the page takes a picture. */
export function asPicture(picture: LibraryPicture | LibraryCard): Picture {
  const sized = picture as LibraryCard;
  return { id: picture.id, name: shownName(picture), width: sized.width ?? undefined, height: sized.height ?? undefined };
}

/** A moment as the card says it: "24 Nov 14:02". */
export function momentWords(ms: number): string {
  const at = new Date(ms);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const two = (n: number) => String(n).padStart(2, "0");
  return `${at.getDate()} ${months[at.getMonth()]} ${two(at.getHours())}:${two(at.getMinutes())}`;
}
