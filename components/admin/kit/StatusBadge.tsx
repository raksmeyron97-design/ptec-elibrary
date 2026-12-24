export type StatusTone = "success" | "warning" | "danger" | "info" | "brand" | "neutral";

/** Text and dot colours, every one AA on white and on the page ground. */
const TONES: Record<StatusTone, string> = {
  success: "text-success-text [--adm-status:var(--ptec-success)]",
  warning: "text-warning-text [--adm-status:var(--ptec-accent)]",
  danger: "text-danger-text [--adm-status:var(--ptec-danger)]",
  info: "text-info-text [--adm-status:var(--ptec-info)]",
  brand: "text-brand [--adm-status:var(--ptec-brand)]",
  neutral: "text-text-muted",
};

/**
 * A state, as a coloured dot and a word. No pill: a table with one in every row
 * was a column of boxes competing with the titles beside it. The word always
 * carries the meaning; the colour only helps the eye find it.
 */
export default function StatusBadge({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: StatusTone;
  children: React.ReactNode;
  className?: string;
}) {
  return <span className={`adm-status text-sm font-medium ${TONES[tone]} ${className}`}>{children}</span>;
}
