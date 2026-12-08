// The top bar of every frame (the v0.3 board's "Top bar": five controls): the wordmark, where
// you are (kit ▸ task), Search ⌘K, History and the pages that sit beside it, the panel
// toggles on a page of three columns, the spend meter, and ⋯ (the pages of its menu). Fixed
// widths, so nothing in it moves as its words change.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { COPY, PRODUCT_NAME } from "../copy/glossary";
import type { Meter } from "../shell/money";
import { SpendMeter } from "./SpendMeter";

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
  onSearch?: () => void;
}

export function TopBar({ homeHref, where, links, toggles, meter, meterHref, menu, onSearch }: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header class="top-bar">
      <a class="top-bar__wordmark" href={homeHref}>
        {PRODUCT_NAME}
      </a>
      <div class="top-bar__where">{where}</div>
      <button type="button" class="top-bar__search" onClick={onSearch} aria-keyshortcuts="Meta+K">
        <span>{COPY.search}</span>
        <span class="top-bar__key">⌘K</span>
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
      <span class="top-bar__more-wrap">
        <button type="button" class="top-bar__more" aria-label={COPY.more} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          ⋯
        </button>
        {menuOpen && menu.length > 0 ? (
          <span class="menu" role="menu">
            {menu.map((item) => (
              <a class="menu__item" role="menuitem" href={item.href} key={item.href} onClick={() => setMenuOpen(false)}>
                {item.label}
              </a>
            ))}
          </span>
        ) : null}
      </span>
    </header>
  );
}
