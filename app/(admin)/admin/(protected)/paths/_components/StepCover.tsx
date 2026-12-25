"use client";

import { useState } from "react";
import { BookOpen, FileText, Library, Link2, ScrollText, type LucideIcon } from "lucide-react";
import type { StepResourceType } from "@/app/actions/learning-paths";

const ICONS: Record<StepResourceType, LucideIcon> = { book: BookOpen, research: ScrollText, catalog: Library, publication: FileText, external: Link2 };

/** The cover of a step's book or thesis; a link or a missing cover shows what kind it is. */
export default function StepCover({ url, type }: { url: string | null | undefined; type: StepResourceType }) {
  const [broken, setBroken] = useState<string | null>(null);
  const Icon = ICONS[type];
  return url && url !== broken ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" loading="lazy" className="ct-cover" onError={() => setBroken(url)} />
  ) : (
    <span className="ct-cover ct-cover--none" aria-hidden="true">
      <Icon />
    </span>
  );
}
