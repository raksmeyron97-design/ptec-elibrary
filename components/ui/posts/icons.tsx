/**
 * Small inline SVG icon set for the News & Events surfaces. Inline (rather than
 * the shared Icon font) keeps these decorative glyphs aria-hidden and lets each
 * one inherit `currentColor` and sizing from its parent. All are 1em-sized.
 */

type IconProps = { className?: string };

function svgProps(className?: string) {
  return {
    width: 14,
    height: 14,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
    className,
  };
}

export function ArrowRightIcon({ className }: IconProps) {
  return (
    <svg {...svgProps(className)} width={13} height={13}>
      <path d="M5 12h14" />
      <path d="M12 5l7 7-7 7" />
    </svg>
  );
}

export function SearchIcon({ className }: IconProps) {
  return (
    <svg {...svgProps(className)} width={16} height={16}>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3" />
    </svg>
  );
}

export function CloseIcon({ className }: IconProps) {
  return (
    <svg {...svgProps(className)} strokeWidth={2.5}>
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

