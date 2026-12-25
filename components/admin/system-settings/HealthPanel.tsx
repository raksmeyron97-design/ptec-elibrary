"use client";

import { useTranslations } from "next-intl";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { Nothing } from "@/components/admin/insights/parts";
import type { SettingSection } from "@/lib/system-settings/types";
import type { HealthItem } from "./texts";

/** What readers miss on the live site, each with the way to the form that
 *  mends it. */
export default function HealthPanel({ items, onOpen }: { items: HealthItem[]; onOpen: (section: SettingSection) => void }) {
  const t = useTranslations("adminSystemSettings");
  if (items.length === 0) {
    return (
      <Nothing title={t("health.none")}>
        <CircleCheck aria-hidden="true" className="mx-auto mt-3 h-6 w-6 text-success" />
      </Nothing>
    );
  }
  return (
    <ul className="ains-list adm-swap asys-health">
      {items.map((item) => (
        <li key={item.key}>
          <TriangleAlert aria-hidden="true" />
          <div className="min-w-0">
            <p className="adm-title">{t(`health.${item.key}.title` as never)}</p>
            <p className="adm-meta">{t(`health.${item.key}.note` as never)}</p>
          </div>
          <button type="button" className="adm-link" onClick={() => onOpen(item.section)} aria-label={`${t("health.fix")}: ${t(`health.${item.key}.title` as never)}`}>
            {t("health.fix")}
          </button>
        </li>
      ))}
    </ul>
  );
}
