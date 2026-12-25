"use client";

import { useState } from "react";
import GeneratedBookCover from "@/components/ui/books/GeneratedBookCover";
import { isAllowedCoverSource } from "@/lib/isbn/cover-source";

/** The cover a source offers for a found book, or the generated one. */
export default function CandidateCover({ source, title, alt }: { source: string | null; title: string; alt: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="ccf-cover ccf-cover--small">
      {isAllowedCoverSource(source) && !broken ? (
        // Through the same-origin proxy: the provider's image host is not in the CSP.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/admin/catalogs/cover-preview?src=${encodeURIComponent(source)}`}
          alt={alt}
          loading="lazy"
          onError={() => setBroken(true)}
        />
      ) : (
        <GeneratedBookCover title={title} variant="thumbnail" />
      )}
    </div>
  );
}
