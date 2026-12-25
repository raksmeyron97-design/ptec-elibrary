"use client";

import { useState } from "react";
import GeneratedBookCover from "@/components/ui/books/GeneratedBookCover";
import { isSafeImageSrc } from "@/lib/safe-image-src";

/** The book as readers will meet it: its cover, title, author and one line of facts. */
export default function BookPreview({
  cover,
  title,
  author,
  category,
  facts,
  children,
}: {
  /** Address of the cover, or null for the generated one. */
  cover: string | null;
  title: string;
  author?: string | null;
  category?: string | null;
  facts?: string;
  children?: React.ReactNode;
}) {
  // Which address failed, not a boolean: a new one is then untried.
  const [failed, setFailed] = useState<string | null>(null);
  const src = cover !== failed && isSafeImageSrc(cover) ? cover : null;
  return (
    <div className="ccf-preview">
      <div className="ccf-cover" aria-hidden="true">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local pick, the preview route or the storage CDN
          <img
            src={src}
            alt=""
            ref={(node) => {
              // It can fail before hydration attaches onError.
              if (node && node.complete && node.naturalWidth === 0) setFailed(src);
            }}
            onError={() => setFailed(src)}
          />
        ) : (
          <GeneratedBookCover title={title} author={author} category={category} variant="card" />
        )}
      </div>
      <div>
        <p className="adm-title">{title}</p>
        {author && <p>{author}</p>}
        {facts && <p className="adm-meta">{facts}</p>}
        {children}
      </div>
    </div>
  );
}
