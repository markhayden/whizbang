// The step chain (the v0.3 board, D; O1-68, O1-90): each step of a recipe shows what it made
// and opens its own run; the step being looked at is ringed in gold. A step that didn't run
// says so under the chain, with its reason and the one way on.
import type { ComponentChildren } from "preact";
import { COPY } from "../copy/glossary";

export interface ChainStep {
  name: string;
  /** "grow, close, plug · 0.3 s". */
  line: string;
  /** What the step made, small: a picture, or a mask drawn on the canvas ground. */
  made?: ComponentChildren;
  /** The step's own run. */
  href: string;
}

export function StepChain({ steps, current }: { steps: ChainStep[]; current?: number }) {
  return (
    <ol class="chain">
      {steps.map((step, index) => (
        <li class="chain__step" key={step.href}>
          {index > 0 ? (
            <span class="chain__arrow" aria-hidden="true">
              →
            </span>
          ) : null}
          <a class={`chain__open${index === current ? " chain__open--current" : ""}`} href={step.href} aria-current={index === current ? "step" : undefined}>
            <span class="chain__made">{step.made}</span>
            <span class="chain__name">{`${index + 1} · ${step.name}`}</span>
            <span class="chain__line">{step.line}</span>
          </a>
        </li>
      ))}
    </ol>
  );
}

export interface StepFailedProps {
  number: number;
  name: string;
  said: string;
  action?: { label: string; href?: string; onClick?: () => void };
}

export function StepFailed({ number, name, said, action }: StepFailedProps) {
  return (
    <div class="step-failed" role="alert">
      <span class="step-failed__mark" aria-hidden="true">
        ✕
      </span>
      <div class="step-failed__body">
        <span class="step-failed__title">{COPY.step.didntRun(number, name)}</span>
        <span class="step-failed__said">{said}</span>
      </div>
      {action ? (
        action.href ? (
          <a class="step-failed__action" href={action.href}>
            {action.label}
          </a>
        ) : (
          <button type="button" class="step-failed__action" onClick={action.onClick}>
            {action.label}
          </button>
        )
      ) : null}
    </div>
  );
}
