"use client";

import { Check } from "lucide-react";

export type Step = { key: string; label: string; state?: "done" | "error" };

/** The steps of a long form, in the navy band. */
export default function Steps({
  steps,
  active,
  label,
  onSelect,
}: {
  steps: Step[];
  active: string;
  label: string;
  onSelect: (key: string) => void;
}) {
  return (
    <nav aria-label={label} className="ct-steps">
      <ol>
        {steps.map((step, i) => (
          <li key={step.key}>
            <button type="button" aria-current={step.key === active ? "step" : undefined} data-state={step.state} onClick={() => onSelect(step.key)}>
              <span aria-hidden="true">{step.state === "done" && step.key !== active ? <Check /> : step.state === "error" ? "!" : i + 1}</span>
              {step.label}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
