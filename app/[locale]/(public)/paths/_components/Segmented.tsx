import type { ReactNode } from "react";

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  count?: string;
}

/** One choice of a few. The pill under the chosen one slides (use-glide.ts). */
export default function Segmented<T extends string>({
  name,
  label,
  value,
  options,
  onChange,
}: {
  /** Unique on the page: it names the pill. */
  name: string;
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex max-w-full gap-0.5 overflow-x-auto rounded-xl bg-divider p-[3px] [scrollbar-width:none]">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`focus-field relative isolate flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-label transition-colors duration-200 lg:min-h-9 lg:px-4 ${
              on ? "font-semibold text-brand" : "font-medium text-text-muted hover:text-brand"
            }`}
          >
            {on && (
              <span
                aria-hidden="true"
                data-glide={`pill-${name}`}
                className="absolute inset-0 -z-10 rounded-lg bg-bg-surface shadow-[0_1px_3px_rgb(14_27_63/0.16)]"
              />
            )}
            {o.label}
            {o.count && <span className="text-[12px] tabular-nums opacity-75">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
