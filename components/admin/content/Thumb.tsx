"use client";

import { useState } from "react";
import { Image as ImageIcon } from "lucide-react";

/** The photo of a post or a path in a list; a quiet frame when there is none. */
export default function Thumb({ url, className = "" }: { url: string | null; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!url || broken === url) {
    return (
      <span className={`ct-thumb ct-thumb--none ${className}`} aria-hidden="true">
        <ImageIcon />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" loading="lazy" className={`ct-thumb ${className}`} onError={() => setBroken(url)} />
  );
}
