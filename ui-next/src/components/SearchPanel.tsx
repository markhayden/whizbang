// Search and Send to (the v0.3 board, F; O1-10, 13, 81): grouped, each kind looks different,
// and the likely next step first. Search's answers are tasks (in their kit's tone), pictures
// (small copies, the rest counted), examples (with the kit that tries them) and tools (by
// their code names); the row picked with the arrows says ↵. Send to puts the suggested next
// tasks first, then each kit's other tasks counted, then saving, copying and downloading; or,
// when no task takes the result, says so above them (task B6).
import type { ComponentChildren } from "preact";
import { COPY } from "../copy/glossary";
import type { Tone } from "./kitTone";
import { Thumb } from "./Thumb";

export interface Found {
  tasks: Array<{ title: string; tone: Tone; aside: string; href: string }>;
  pictures: { names: string[]; count: number; href: string };
  examples: Array<{ title: string; aside: string; href: string }>;
  tools: Array<{ name: string; aside: string; href: string }>;
}

export function SearchPanel({ words, found, picked = 0, onWords }: { words: string; found: Found; picked?: number; onWords?: (words: string) => void }) {
  const group = (title: string, children: ComponentChildren) => (
    <section class="search__group" aria-label={title}>
      <h3 class="search__title">{title.toUpperCase()}</h3>
      {children}
    </section>
  );
  const shown = found.pictures.names.slice(0, 3);
  return (
    <div class="search" role="dialog" aria-label={COPY.search}>
      <label class="search__field">
        <svg class="search__glass" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5" />
          <path d="M9.5 9.5 L13 13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
        </svg>
        <input class="search__input" type="search" value={words} aria-label={COPY.search} onInput={(event) => onWords?.((event.target as HTMLInputElement).value)} />
        <span class="search__esc">{COPY.found.esc}</span>
      </label>
      {found.tasks.length
        ? group(
            COPY.found.tasks,
            found.tasks.map((task, index) => (
              <a class={`search__row${index === picked ? " search__row--picked" : ""}`} href={task.href} aria-current={index === picked ? "true" : undefined} key={task.href}>
                <span class={`search__tone tone--${task.tone}`} />
                <span class="search__name">{task.title}</span>
                <span class="search__aside">{task.aside}</span>
                {index === picked ? (
                  <span class="search__enter" aria-hidden="true">
                    ↵
                  </span>
                ) : null}
              </a>
            )),
          )
        : null}
      {found.pictures.count
        ? group(
            `${COPY.found.pictures} · ${found.pictures.count}`,
            <div class="search__pictures">
              {shown.map((name) => (
                <a class="search__picture" href={found.pictures.href} key={name}>
                  <Thumb size="step" />
                  <span class="search__picture-name">{name}</span>
                </a>
              ))}
              {found.pictures.count > shown.length ? (
                <a class="search__more" href={found.pictures.href}>
                  {`+${found.pictures.count - shown.length}`}
                </a>
              ) : null}
            </div>,
          )
        : null}
      {found.examples.length
        ? group(
            COPY.found.examples,
            found.examples.map((example) => (
              <a class="search__row" href={example.href} key={example.href}>
                <span class="search__name">{example.title}</span>
                <span class="search__aside">{example.aside}</span>
              </a>
            )),
          )
        : null}
      {found.tools.length
        ? group(
            COPY.found.tools,
            found.tools.map((tool) => (
              <a class="search__row" href={tool.href} key={tool.href}>
                <span class="search__name search__name--code">{tool.name}</span>
                <span class="search__aside">{tool.aside}</span>
              </a>
            )),
          )
        : null}
    </div>
  );
}

export interface SendToProps {
  suggested: Array<{ title: string; line: string; tone: Tone; href: string }>;
  kits: Array<{ name: string; count: number; some: string[]; href: string }>;
  onSave?: () => void;
  onCopy?: () => void;
  onDownload?: () => void;
}

export function SendTo({ suggested, kits, onSave, onCopy, onDownload }: SendToProps) {
  return (
    <div class="send-to" role="menu" aria-label={COPY.sendTo.label}>
      {suggested.length === 0 && kits.length === 0 ? <span class="send-to__none">{COPY.sendToNone}</span> : <span class="send-to__suggested">{COPY.sendTo.suggested}</span>}
      {suggested.map((one, index) => (
        <a class={`send-to__next${index === 0 ? " send-to__next--first" : ""}`} role="menuitem" href={one.href} key={one.href}>
          <span class={`send-to__tone tone--${one.tone}`} />
          <span class="send-to__words">
            <span class="send-to__title">{one.title}</span>
            <span class="send-to__line">{one.line}</span>
          </span>
        </a>
      ))}
      <span class="send-to__rule" />
      {kits.map((kit) => (
        <a class="send-to__kit" role="menuitem" href={kit.href} key={kit.name}>
          <span class="send-to__kit-name">{`${kit.name} · ${kit.count}`.toUpperCase()}</span>
          <span class="send-to__some">{[...kit.some, `+${kit.count - kit.some.length}`].join(" · ")}</span>
        </a>
      ))}
      <span class="send-to__rule" />
      <span class="send-to__foot">
        <button type="button" role="menuitem" class="send-to__act" onClick={onSave}>
          {COPY.sendTo.save}
        </button>
        <button type="button" role="menuitem" class="send-to__act" onClick={onCopy}>
          {COPY.sendTo.copy}
        </button>
        <button type="button" role="menuitem" class="send-to__act" onClick={onDownload}>
          {COPY.sendTo.download}
        </button>
      </span>
    </div>
  );
}
