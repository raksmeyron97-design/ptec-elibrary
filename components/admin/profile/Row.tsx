"use client";

import { useId } from "react";
import { ERROR_CLASS, INPUT_CLASS, INPUT_INVALID_CLASS } from "@/components/admin/kit/form";

type ControlProps = {
  id: string;
  className: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
};

/** One setting: its name and hint at the side, the field next to it. */
export default function Row({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (control: ControlProps) => React.ReactNode;
}) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="me-row">
      <div>
        <label htmlFor={id}>{label}</label>
        {hint && <p id={`${id}-hint`}>{hint}</p>}
      </div>
      <div>
        {children({
          id,
          className: error ? `${INPUT_CLASS} ${INPUT_INVALID_CLASS}` : INPUT_CLASS,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": describedBy,
        })}
        {error && (
          <p id={`${id}-error`} role="alert" className={ERROR_CLASS}>
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
