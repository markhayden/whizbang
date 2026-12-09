// Empty (D4.01; C1.0, 6): nothing here yet. It says what will appear and the one way to
// make it appear; no illustration. It fills the place its content will take, so nothing
// jumps when the content comes.
export interface EmptyStateProps {
  /** The place's small capital heading: "HISTORY". */
  place?: string;
  title?: string;
  said: string;
  action?: { label: string; href: string };
}

export function EmptyState({ place, title, said, action }: EmptyStateProps) {
  return (
    <section class="empty">
      {place ? <div class="empty__place">{place}</div> : null}
      <div class="empty__body">
        {title ? <h2 class="empty__title">{title}</h2> : null}
        <p class="empty__said">{said}</p>
        {action ? (
          <a class="empty__action" href={action.href}>
            {action.label}
          </a>
        ) : null}
      </div>
    </section>
  );
}
