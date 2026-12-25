"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Wrench } from "lucide-react";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import FixDialog, { type FixTarget } from "./FixDialog";

/** "Fix" beside a failed search in the ranking. */
export default function FixButton(target: FixTarget) {
  const t = useTranslations("adminSearchInsights.zero");
  const [open, setOpen] = useState(false);
  if (!useCan("insights.searchCurate")) return null;
  return (
    <>
      <button type="button" className="adm-link" aria-haspopup="dialog" aria-label={t("fixFor", { term: target.term })} onClick={() => setOpen(true)}>
        <Wrench aria-hidden="true" />
        {t("fix")}
      </button>
      <FixDialog target={target} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
