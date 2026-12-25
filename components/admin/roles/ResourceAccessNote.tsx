"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Info } from "lucide-react";

import { resourceCapabilities } from "@/lib/admin/access-policy";
import type { PermLevel } from "@/lib/types/roles";

/**
 * The name of a feature, what it is, and on request what each level lets the
 * role do there. The list is read out of ROUTE_POLICIES and ACTION_POLICIES, so
 * it cannot go stale: a route added to the registry appears here.
 */
export default function ResourceAccessNote({
  resource,
  label,
  description,
  level,
  elevated,
  delegatable,
}: {
  resource: string;
  label: string;
  description: string;
  level: PermLevel;
  /** Granting this resource hands over authority beyond its own pages. */
  elevated?: boolean;
  /** The viewer is a super admin, so they may actually move an elevated row. */
  delegatable?: boolean;
}) {
  const t = useTranslations("adminRoles.semantics");
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const caps = resourceCapabilities(resource);
  const lists = [
    { title: t("unlockedByRead"), items: caps.readRoutes },
    { title: t("unlockedByWrite"), items: caps.writeRoutes },
    { title: t("writeActions", { count: caps.writeActions.length }), items: caps.writeActions },
  ].filter((list) => list.items.length > 0);

  return (
    <div className="role-feature">
      <div className="role-feature-name">
        <b>{label}</b>
        <button
          type="button"
          className="adm-act"
          aria-expanded={open}
          aria-controls={open ? detailId : undefined}
          aria-label={`${label}: ${open ? t("hideDetail") : t("showDetail")}`}
          title={open ? t("hideDetail") : t("showDetail")}
          onClick={() => setOpen((v) => !v)}
        >
          <Info aria-hidden="true" />
        </button>
      </div>
      {description && <div className="ppl-sub">{description}</div>}

      {/* The one row whose level alone understates what is handed over: it says
          so in words, and says who may hand it over. */}
      {elevated && (
        <div className="role-elevated">
          {t("elevatedResource")}
          {!delegatable && <> {t("elevatedSuperAdminOnly")}</>}
        </div>
      )}

      {open && (
        <div id={detailId} className="role-detail">
          <div>{t(`grants.${level}`)}</div>
          <dl>
            {lists.map((list) => (
              <div key={list.title}>
                <dt>{list.title}</dt>
                {list.items.map((item) => (
                  <dd key={item} className="font-mono">{item}</dd>
                ))}
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}
