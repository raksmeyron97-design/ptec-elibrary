import { useLocale } from "next-intl";
import { localizeDigits } from "@/components/ui/theses/record/display";
import { SECTION_HEADING_LATIN_FIRST } from "@/components/ui/record/styles";

/**
 * A section heading inside a journal article: Abstract, Full text, Figures,
 * References, Authors. The count is plain muted numerals after the name,
 * separated by a real space so the accessible name is "References 14".
 *
 * `aside` is for a control that belongs to the section (the abstract's
 * language tabs) and sits on the heading's line.
 */
export default function ArticleSectionHeading({
  id,
  children,
  count,
  aside,
}: {
  /** Wired to the section's aria-labelledby. */
  id?: string;
  children: React.ReactNode;
  count?: number;
  aside?: React.ReactNode;
}) {
  const locale = useLocale();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
      <h2 id={id} className={`min-w-0 ${SECTION_HEADING_LATIN_FIRST}`}>
        {children}
        {count !== undefined && (
          <>
            {" "}
            <span className="font-sans text-[15px] font-normal tabular-nums text-text-muted">{localizeDigits(String(count), locale)}</span>
          </>
        )}
      </h2>
      {aside}
    </div>
  );
}
