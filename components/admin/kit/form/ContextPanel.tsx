import type { LucideIcon } from "lucide-react";
import "./styles";

/**
 * A titled block in the side column: what the author has typed, seen another
 * way. Two of them in a row are parted by a hairline.
 *
 * The same component renders in the side column and inline below the fields,
 * so it carries no positioning of its own — `FormShell` owns where it sits.
 */
export default function ContextPanel({
  title,
  hint,
  children,
}: {
  title: string;
  /** Accepted for existing callers; the heading is words only. */
  icon?: LucideIcon;
  /** One line under the title, for what the panel is showing. */
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="af-side">
      <h2 className="af-h">{title}</h2>
      {hint && <p className="af-sub">{hint}</p>}
      <div className="af-side-body">{children}</div>
    </section>
  );
}
