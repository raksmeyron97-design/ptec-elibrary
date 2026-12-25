"use client";

import { Fragment } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";

/** Where you are: every folder on the way is a way back. */
export default function StorageBreadcrumbs({ folder, onNavigate }: { folder: string; onNavigate: (folder: string) => void }) {
  const t = useTranslations("adminStorage.breadcrumb");
  const tCat = useTranslations("adminStorage.categories");
  const segments = folder ? folder.split("/") : [];
  const crumbs = [
    { path: "", label: t("root") },
    ...segments.map((seg, i) => ({ path: segments.slice(0, i + 1).join("/"), label: i === 0 && tCat.has(seg as never) ? tCat(seg as never) : seg })),
  ];
  return (
    <nav aria-label={t("label")} className="asys-crumbs">
      {crumbs.map((crumb, i) => (
        <Fragment key={crumb.path}>
          {i > 0 && <ChevronRight aria-hidden="true" />}
          {i === crumbs.length - 1 ? (
            <b aria-current="page">{crumb.label}</b>
          ) : (
            <button type="button" className="adm-link" onClick={() => onNavigate(crumb.path)}>
              {crumb.label}
            </button>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
