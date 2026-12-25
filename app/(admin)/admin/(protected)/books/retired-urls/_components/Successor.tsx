"use client";

import EbookCover from "@/components/admin/ebooks/EbookCover";

/**
 * A live record that could take over an old address: its cover, its title, and
 * its own address as a link to the live site, so a librarian can look at it
 * before choosing it.
 */
export default function Successor({
  path,
  title,
  coverUrl,
  note,
  children,
}: {
  path: string;
  title: string | null;
  coverUrl?: string | null;
  note?: string;
  /** The button that chooses it, for someone who may. */
  children?: React.ReactNode;
}) {
  // Stored paths are decoded; an href is not.
  const href = path.split("/").map(encodeURIComponent).join("/");
  return (
    <div className="ebk-successor">
      {/* A subject is not a book and has no cover to miss. */}
      {!path.startsWith("/subjects/") && <EbookCover coverUrl={coverUrl ?? null} title={title ?? path} size="small" />}
      <div>
        {title && (
          <div className="adm-title" dir="auto">
            {title}
          </div>
        )}
        <a href={href} target="_blank" rel="noreferrer" className="ebk-successor-path" dir="auto">
          {path}
        </a>
        {note && <div className="adm-meta">{note}</div>}
      </div>
      {children}
    </div>
  );
}
