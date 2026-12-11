// Tabs (the v0.3 board's standard controls and evidence panel): words on a rule, the one
// shown in ink over a gold underline; a count after a tab's words, or a gold dot on a tab
// that holds something off.
export interface Tab {
  id: string;
  label: string;
  count?: number;
  /** Something in this tab is off: a gold dot, named for a reader that does not see it. */
  flagged?: string;
}

export function Tabs({ tabs, current, label, onPick }: { tabs: Tab[]; current: string; label: string; onPick?: (id: string) => void }) {
  return (
    <div class="tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button type="button" role="tab" class={`tabs__tab${tab.id === current ? " tabs__tab--on" : ""}`} aria-selected={tab.id === current} tabIndex={tab.id === current ? 0 : -1} key={tab.id} onClick={() => onPick?.(tab.id)}>
          {tab.label}
          {tab.count !== undefined ? <span class="tabs__count">{tab.count}</span> : null}
          {tab.flagged ? <span class="tabs__dot" role="img" aria-label={tab.flagged} /> : null}
        </button>
      ))}
    </div>
  );
}
