"use client";

import { useTranslations } from "next-intl";
import { splitDuration } from "@/lib/learning-paths/format";

/** "3 modules, 7 steps" and "3 h 25 min", in the reader's language. */
export function usePathWords() {
  const t = useTranslations("adminPaths");
  return {
    shape: (modules: number, steps: number) => t("structure", { modules, steps }),
    time: (minutes: number | null) => {
      const split = splitDuration(minutes);
      if (!split) return null;
      if (split.hours === 0) return t("time.minutes", { minutes: split.minutes });
      return split.minutes === 0 ? t("time.hours", { hours: split.hours }) : t("time.both", { hours: split.hours, minutes: split.minutes });
    },
  };
}
