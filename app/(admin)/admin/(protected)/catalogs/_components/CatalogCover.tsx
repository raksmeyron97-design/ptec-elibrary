"use client";

import { useCallback, useState } from "react";
import GeneratedBookCover from "@/components/ui/books/GeneratedBookCover";

/**
 * A book's cover in a list, or the generated one readers see when there is
 * none. `onBroken` tells the row that the stored address does not load, so
 * someone can repair it. Decorative: the title is always beside it.
 */
export default function CatalogCover({
  coverUrl,
  seed,
  category,
  onBroken,
}: {
  coverUrl: string | null;
  seed: string;
  category?: string | null;
  onBroken?: () => void;
}) {
  // Which address failed, not a boolean: a new one is then untried.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const fail = useCallback(() => {
    setFailedUrl(coverUrl);
    onBroken?.();
  }, [coverUrl, onBroken]);

  // The image can fail before hydration attaches onError.
  const imgRef = useCallback(
    (node: HTMLImageElement | null) => {
      if (node && node.complete && node.naturalWidth === 0) fail();
    },
    [fail],
  );

  return (
    <div className="cat-cover" aria-hidden="true">
      {coverUrl && failedUrl !== coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote covers on the storage CDN; the admin never optimises them
        <img ref={imgRef} src={coverUrl} alt="" loading="lazy" decoding="async" onError={fail} />
      ) : (
        <GeneratedBookCover title="" seed={seed} category={category} variant="thumbnail" />
      )}
    </div>
  );
}
