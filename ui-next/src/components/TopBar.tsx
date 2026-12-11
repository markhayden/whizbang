// The top bar of every frame (the v0.3 board's "Top bar": five controls): the wordmark, where
// you are (kit ▸ task), Search ⌘K, History and the pages that sit beside it, the panel
// toggles on a page of three columns, the spend meter, and ⋯ (the pages of its menu). Fixed
// widths, so nothing in it moves as its words change. The ⋯ menu shuts on Escape, which
// gives the focus back to ⋯, and on a press anywhere outside it; Search's key is ⌘K on a Mac
// and Ctrl+K elsewhere, as src/shell/keys.ts takes either.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { COPY } from "../copy/glossary";
import type { Meter } from "../shell/money";
import { SpendMeter } from "./SpendMeter";
import { Wordmark } from "./Wordmark";

export interface TopLink {
  label: string;
  href: string;
  current?: boolean;
}

export interface TopBarProps {
  homeHref: string;
  /** Where you are: the kit chip and the task (`Where`), or nothing on a page with no kit. */
  where?: ComponentChildren;
  links: TopLink[];
  /** The panel toggles, on a page of three columns. */
  toggles?: ComponentChildren;
  meter: Meter | null;
  meterHref?: string;
  menu: TopLink[];
  /** What ⋯ does beside its pages: Quit (task B9b). */
  actions?: Array<{ label: string; onPick: () => void }>;
  onSearch?: () => void;
  /** The wordmark's art, once it is committed; the name in type until then. */
  wordmark?: string;
  /** Whether the page runs on a Mac, which says ⌘K; by the browser's platform when not given. */
  mac?: boolean;
}

/** Whether the browser says it runs on a Mac (or an iPad, whose keyboards have ⌘). */
export function onMac(nav: Pick<Navigator, "platform" | "userAgent"> | undefined = typeof navigator === "undefined" ? undefined : navigator): boolean {
  if (!nav) return false;
  return /Mac|iPhone|iPad/.test(nav.platform || nav.userAgent || "");
}

export function TopBar({ homeHref, wordmark, where, links, toggles, meter, meterHref, menu, actions = [], onSearch, mac = onMac() }: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      more.current?.focus();
    };
    const press = (event: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", press);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", press);
    };
  }, [menuOpen]);
  return (
    <header class="top-bar">
      <a class="top-bar__wordmark" href={homeHref}>
        <Wordmark src={wordmark} />
      </a>
      <div class="top-bar__where">{where}</div>
      <button type="button" class="top-bar__search" onClick={onSearch} aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}>
        <span>{COPY.search}</span>
        <span class="top-bar__key">{mac ? COPY.searchKey.mac : COPY.searchKey.other}</span>
      </button>
      <span class="top-bar__links">
        {links.map((link) => (
          <a class={`top-bar__link${link.current ? " top-bar__link--current" : ""}`} href={link.href} aria-current={link.current ? "page" : undefined} key={link.href}>
            {link.label}
          </a>
        ))}
        {toggles}
      </span>
      <SpendMeter meter={meter} href={meterHref} />
      <span class="top-bar__more-wrap" ref={wrap}>
        <button type="button" ref={more} class="top-bar__more" aria-label={COPY.more} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          ⋯
        </button>
        {menuOpen && menu.length + actions.length > 0 ? (
          <span class="menu" role="menu">
            {menu.map((item) => (
              <a class="menu__item" role="menuitem" href={item.href} key={item.href} onClick={() => setMenuOpen(false)}>
                {item.label}
              </a>
            ))}
            {actions.map((item) => (
              <button
                type="button"
                class="menu__item menu__item--action"
                role="menuitem"
                key={item.label}
                onClick={() => {
                  setMenuOpen(false);
                  item.onPick();
                }}
              >
                {item.label}
              </button>
            ))}
          </span>
        ) : null}
      </span>
    </header>
  );
}
