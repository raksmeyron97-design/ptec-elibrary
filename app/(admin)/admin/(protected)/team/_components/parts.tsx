"use client";

import { useState } from "react";
import Image from "next/image";
import { useLocale } from "next-intl";

export type Named = { name_km: string | null; name_en: string | null };

/** The name in the viewer's language first, the other one under it. */
export function useNames() {
  const km = useLocale() === "km";
  return (who: Named) => {
    const [own, other] = km ? [who.name_km, who.name_en] : [who.name_en, who.name_km];
    return {
      main: own || other || "—",
      mainLang: (own ? km : !km) ? "km" : "en",
      other: own ? other : null,
      otherLang: km ? "en" : "km",
    };
  };
}

/** The same choice for any other pair of texts. */
export function useOwnText() {
  const km = useLocale() === "km";
  return (textKm: string | null | undefined, textEn: string | null | undefined) =>
    (km ? textKm || textEn : textEn || textKm) || null;
}

/** "Bopha Lim" → "BL". */
export function initials(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return (words[0].charAt(0) + (words.length > 1 ? words[words.length - 1].charAt(0) : "")).toUpperCase();
}

/** A person's photo, or their initials. The name is always written beside it. */
export function Portrait({ src, name }: { src: string | null; name: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span className="team-photo" aria-hidden="true">
      {src && failed !== src ? (
        <Image src={src} alt="" width={88} height={104} onError={() => setFailed(src)} />
      ) : (
        initials(name)
      )}
    </span>
  );
}
