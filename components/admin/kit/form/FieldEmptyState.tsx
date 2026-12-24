import type { LucideIcon } from "lucide-react";
import "./styles";

/**
 * Empty state for a region *inside* a form panel — an author list with no
 * authors, a curriculum with no modules.
 *
 * Distinct from `components/admin/kit/EmptyState`, which frames a whole page at
 * `py-16`: that height inside a tab pushes the fields below it off the screen,
 * so this runs at `py-8` and carries no page-level weight. It replaces the
 * one-line dashed paragraphs each form had grown independently, which stated the
 * fact ("No authors yet") but not the move — an author reading "No modules yet"
 * still had to hunt for the button that fixes it.
 *
 * `action` is where that button goes. Server-component safe.
 */
export default function FieldEmptyState({
  title,
  description,
  action,
}: {
  /** Accepted for existing callers; the box is words only. */
  icon?: LucideIcon;
  title: string;
  /** One line on what this region is for, or what to do first. */
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="af-empty">
      <b>{title}</b>
      {description && <p>{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
