"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Copy, ExternalLink, Eye, EyeOff, Pencil, Star, Trash2 } from "lucide-react";
import RowMenu from "@/components/admin/users/RowMenu";
import type { TeamMemberRow } from "../actions";
import { missingTexts } from "./member-filters";
import { Portrait, useNames, useOwnText } from "./parts";

export type MemberRowActions = {
  onSelect: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onTogglePublish: () => void;
  onReorder: (direction: "up" | "down") => void;
};

export default function MemberRow({
  member,
  canManage,
  /** Set only while the list is in the public order, where moving makes sense. */
  place,
  isBusy,
  isPending,
  isSelected,
  onSelect,
  onDelete,
  onDuplicate,
  onTogglePublish,
  onReorder,
}: {
  member: TeamMemberRow;
  canManage: boolean;
  place: { first: boolean; last: boolean } | null;
  isBusy: boolean;
  isPending: boolean;
  isSelected: boolean;
} & MemberRowActions) {
  const t = useTranslations("adminTeam");
  const { main, mainLang, other, otherLang } = useNames()(member);
  const position = useOwnText()(member.position_km, member.position_en);
  const missing = missingTexts(member);
  const editHref = `/admin/team/${member.id}/edit`;

  return (
    <li className="team-row" data-chosen={isSelected || undefined} aria-busy={isBusy || undefined}>
      {canManage && (
        <label className="ppl-tick">
          <input type="checkbox" checked={isSelected} onChange={onSelect} aria-label={t("row.select", { name: main })} />
        </label>
      )}
      <div className="team-who">
        <Portrait src={member.photo_url} name={member.name_en} />
        <div>
          <div className="team-name">
            {canManage ? (
              <Link href={editHref} className="ppl-name" lang={mainLang}>{main}</Link>
            ) : (
              <span className="ppl-name" lang={mainLang}>{main}</span>
            )}
            {member.is_featured && (
              <span title={t("row.featured")}>
                <Star aria-hidden="true" />
                <span className="sr-only">{t("row.featured")}</span>
              </span>
            )}
          </div>
          {other && <div className="ppl-mail" lang={otherLang}>{other}</div>}
        </div>
      </div>
      <div className="team-work">
        <div>{position ?? <span className="ppl-quiet">{t("row.noPosition")}</span>}</div>
        {member.user_email && <div className="ppl-mail">{member.user_email}</div>}
      </div>
      <div className="team-gaps" data-missing={missing.length > 0 || undefined}>
        {missing.length === 0
          ? t("row.complete")
          : t("row.missing", { list: missing.map((gap) => t(`row.gap.${gap}`)).join(", ") })}
      </div>
      <div className="team-state">
        <span className={`adm-word ${member.is_published ? "adm-word--ok" : "adm-word--wait"}`}>
          {member.is_published ? t("public") : t("draft")}
        </span>
      </div>
      {canManage && (
        <div className="team-acts">
          {place && (
            <>
              <button type="button" className="adm-act" disabled={isPending || place.first} onClick={() => onReorder("up")} aria-label={t("row.up", { name: main })}>
                <ArrowUp aria-hidden="true" />
              </button>
              <button type="button" className="adm-act" disabled={isPending || place.last} onClick={() => onReorder("down")} aria-label={t("row.down", { name: main })}>
                <ArrowDown aria-hidden="true" />
              </button>
            </>
          )}
          <button
            type="button"
            className="adm-act"
            disabled={isPending}
            onClick={onTogglePublish}
            title={member.is_published ? t("row.hideShort") : t("row.showShort")}
            aria-label={t(member.is_published ? "row.hide" : "row.show", { name: main })}
          >
            {member.is_published ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </button>
          <Link href={editHref} className="adm-act" aria-label={t("row.edit", { name: main })}>
            <Pencil aria-hidden="true" />
          </Link>
          <RowMenu label={t("row.more", { name: main })} disabled={isPending}>
            {(close) => (
              <>
                {member.is_published && member.slug && (
                  <a
                    role="menuitem"
                    href={`/about/team/${encodeURIComponent(member.slug)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={close}
                    className="adm-pop-row"
                  >
                    <ExternalLink aria-hidden="true" /> {t("row.viewPublic")}
                  </a>
                )}
                <button type="button" role="menuitem" className="adm-pop-row" onClick={() => { close(); onDuplicate(); }}>
                  <Copy aria-hidden="true" /> {t("row.duplicate")}
                </button>
                <button type="button" role="menuitem" className="adm-pop-row ppl-danger" onClick={() => { close(); onDelete(); }}>
                  <Trash2 aria-hidden="true" /> {t("row.delete")}
                </button>
              </>
            )}
          </RowMenu>
        </div>
      )}
    </li>
  );
}
