// The top bar's spend meter, compact (every frame's top bar; spec section 5, "Money"): what
// is counted against the allowance, of the allowance, over a thin bar; it opens Models and
// spend. Hovered or focused, a card says charged and held under what is counted, and
// unresolved beside them, as the books hold them (src/shell/money.ts).
import { useState } from "preact/hooks";
import type { Meter } from "../shell/money";

export function SpendMeter({ meter, href }: { meter: Meter | null; href?: string }) {
  const [open, setOpen] = useState(false);
  if (!meter) return <span class="spend spend--waiting" aria-hidden="true" />;
  const show = () => setOpen(true);
  const hide = () => setOpen(false);
  return (
    <span class="spend-wrap" onMouseEnter={show} onMouseLeave={hide}>
      <a class="spend" href={href} aria-label={meter.label} onFocus={show} onBlur={hide}>
        <span class="spend__figures">
          <span class="spend__counted">{meter.counted}</span>
          <span class="spend__of">{meter.of}</span>
        </span>
        <span class="spend__bar">
          <span class="spend__fill" style={{ width: `${Math.round(meter.share * 1000) / 10}%` }} />
        </span>
      </a>
      {open ? (
        <span class="spend__card" role="tooltip">
          {meter.lines.map((line, index) => (
            <span class={`spend__line${index === 0 ? " spend__line--total" : ""}${line.note ? " spend__line--beside" : ""}`} key={line.label}>
              <span>{line.label}</span>
              <span class="spend__amount">{line.amount}</span>
              {line.note ? <span class="spend__note">{line.note}</span> : null}
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
}
