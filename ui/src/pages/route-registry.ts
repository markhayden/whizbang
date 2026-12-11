// The pages of the new tree register themselves (plan mU, task B1c, item 1; "How the work is
// split"): each page folder holds a `route.ts` that exports `page`, and this gathers them by
// `import.meta.glob`, so no task edits a shared list of routes. A page says which routes it
// takes, how it lays out (one column, or three with its side panels), where the top bar
// puts it, and what it shows. The gallery's page (`#/components`) is not here: it is added
// in the gallery build alone (src/main.tsx, src/gallery/route.ts).
import type { ComponentChildren } from "preact";
import type { Client } from "../api/client";
import type { Hello } from "../api/types";
import type { Tone } from "../components/kitTone";
import type { Route } from "../shell/routes";
import type { SidePanel } from "../shell/Columns";

/** What a page is given. */
export interface PageContext {
  route: Route;
  client: Client;
  hello: Hello | null;
}

/** What a page shows: one column, or three with its side panels. */
export interface PageView {
  main: ComponentChildren;
  left?: SidePanel;
  right?: SidePanel;
  /** Where you are, for the top bar. */
  where?: { kit?: { name: string; tone: Tone }; task?: string };
}

export interface PageEntry {
  /** The page's name: its folder's. */
  name: string;
  /** Whether it shows this route. */
  takes(route: Route): boolean;
  /** Its link in the top bar beside History, or in ⋯, if it has one; the lowest `order` first. */
  link?: { label: string; href: string; place: "bar" | "menu"; order: number };
  view(context: PageContext): PageView;
}

type Modules = Record<string, { page?: PageEntry }>;

/** The pages the modules export, each once, by name; a module that exports none is a mistake. */
export function gather(modules: Modules): PageEntry[] {
  const pages: PageEntry[] = [];
  for (const [path, module] of Object.entries(modules).sort(([a], [b]) => a.localeCompare(b))) {
    const page = module.page;
    if (!page) throw new Error(`${path} exports no page`);
    if (pages.some((one) => one.name === page.name)) throw new Error(`two pages are named ${page.name}`);
    pages.push(page);
  }
  return pages;
}

/** The first page that takes the route, or none. */
export function pageFor(pages: readonly PageEntry[], route: Route): PageEntry | undefined {
  return pages.find((page) => page.takes(route));
}

/** The links each place of the top bar shows, in order. */
export function linksOf(pages: readonly PageEntry[], place: "bar" | "menu"): Array<{ label: string; href: string }> {
  return pages
    .flatMap((page) => (page.link && page.link.place === place ? [page.link] : []))
    .sort((a, b) => a.order - b.order)
    .map(({ label, href }) => ({ label, href }));
}

/** Every page of `src/pages/*\/route.ts`. */
export const PAGES: readonly PageEntry[] = gather(import.meta.glob<{ page?: PageEntry }>("./*/route.ts", { eager: true }));
