"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, UserMinus, UserRoundPen } from "lucide-react";
import RowMenu from "@/components/admin/users/RowMenu";
import { Portrait, useNames, useOwnText } from "../../_components/parts";
import type { CommitteeMemberRow } from "../actions";

/** One person's place on the committee. Their own record is only linked to. */
export default function SeatRow({
  seat,
  first,
  last,
  canManage,
  busy,
  isPending,
  onEdit,
  onRemove,
  onTogglePublish,
  onReorder,
}: {
  seat: CommitteeMemberRow;
  first: boolean;
  last: boolean;
  canManage: boolean;
  busy: boolean;
  isPending: boolean;
  onEdit: () => void;
  onRemove: () => void;
  onTogglePublish: () => void;
  onReorder: (direction: "up" | "down") => void;
}) {
  const t = useTranslations("adminTeam");
  const names = useNames();
  const own = useOwnText();
  const { person } = seat;
  const shown = person ? names(person) : null;
  const name = shown?.main ?? t("seat.gone");
  const role = own(seat.role_km, seat.role_en);
  const position = own(person?.position_km, person?.position_en);

  return (
    <li className="team-row" aria-busy={busy || undefined}>
      <div className="team-who">
        <Portrait src={person?.photo_url ?? null} name={person?.name_en ?? null} />
        <div>
          <div className="ppl-name" lang={shown?.mainLang}>{name}</div>
          {shown?.other && <div className="ppl-mail" lang={shown.otherLang}>{shown.other}</div>}
        </div>
      </div>
      <div className="team-work">
        <div>{role ?? <span className="ppl-quiet">{t("seat.noRole")}</span>}</div>
        {position && <div className="ppl-mail">{position}</div>}
      </div>
      {/* The committee page links to a person only while they are public. */}
      <div className="team-gaps" data-missing={person && !person.is_published ? true : undefined}>
        {person && !person.is_published ? t("seat.personHidden") : ""}
      </div>
      <div className="team-state">
        <span className={`adm-word ${seat.is_published ? "adm-word--ok" : "adm-word--wait"}`}>
          {seat.is_published ? t("public") : t("draft")}
        </span>
      </div>
      {canManage && (
        <div className="team-acts">
          <button type="button" className="adm-act" disabled={isPending || first} onClick={() => onReorder("up")} aria-label={t("row.up", { name })}>
            <ArrowUp aria-hidden="true" />
          </button>
          <button type="button" className="adm-act" disabled={isPending || last} onClick={() => onReorder("down")} aria-label={t("row.down", { name })}>
            <ArrowDown aria-hidden="true" />
          </button>
          <button
            type="button"
            className="adm-act"
            disabled={isPending}
            onClick={onTogglePublish}
            title={seat.is_published ? t("row.hideShort") : t("row.showShort")}
            aria-label={t(seat.is_published ? "seat.hide" : "seat.show", { name })}
          >
            {seat.is_published ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </button>
          <button type="button" className="adm-act" disabled={isPending} onClick={onEdit} aria-label={t("seat.edit", { name })}>
            <Pencil aria-hidden="true" />
          </button>
          <RowMenu label={t("row.more", { name })} disabled={isPending}>
            {(close) => (
              <>
                {person && (
                  <Link role="menuitem" href={`/admin/team/${person.id}/edit`} className="adm-pop-row">
                    <UserRoundPen aria-hidden="true" /> {t("seat.openPerson")}
                  </Link>
                )}
                <button type="button" role="menuitem" className="adm-pop-row ppl-danger" onClick={() => { close(); onRemove(); }}>
                  <UserMinus aria-hidden="true" /> {t("seat.remove")}
                </button>
              </>
            )}
          </RowMenu>
        </div>
      )}
    </li>
  );
}
