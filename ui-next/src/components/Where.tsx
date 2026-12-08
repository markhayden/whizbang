// Where you are, in the top bar (every frame's top bar; the v0.3 board's "Top bar"): the kit
// chip in its kit's tone, which opens the kit switcher, then the task, which opens the task's
// menu. A page with no kit (Home, History) shows neither.
import type { Tone } from "./kitTone";

export interface WhereProps {
  kit?: { name: string; tone: Tone };
  task?: string;
  onKit?: () => void;
  onTask?: () => void;
}

export function Where({ kit, task, onKit, onTask }: WhereProps) {
  return (
    <nav class="where">
      {kit ? (
        <button type="button" class="where__kit" aria-haspopup="menu" onClick={onKit}>
          <span class={`where__tone tone--${kit.tone}`} />
          <span class="where__kit-name">{kit.name}</span>
          <span class="where__caret">▾</span>
        </button>
      ) : null}
      {kit && task ? <span class="where__slash">/</span> : null}
      {task ? (
        <button type="button" class="where__task" aria-haspopup="menu" onClick={onTask}>
          {task} ▾
        </button>
      ) : null}
    </nav>
  );
}
