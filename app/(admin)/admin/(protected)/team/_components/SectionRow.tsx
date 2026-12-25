"use client";

import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Trash2 } from "lucide-react";
import type { SectionTexts } from "./SectionDialog";
import { useNames, useOwnText } from "./parts";

/** One section in the order readers see them. */
export default function SectionRow({
  section,
  people,
  visible,
  canManage,
  busy,
  first,
  last,
  canReorder = true,
  onReorder,
  onToggle,
  onEdit,
  onDelete,
}: {
  section: SectionTexts;
  /** "4 members" */
  people: string;
  visible: boolean;
  canManage: boolean;
  busy: boolean;
  first: boolean;
  last: boolean;
  /** False while a search hides some of the neighbours. */
  canReorder?: boolean;
  onReorder: (direction: "up" | "down") => void;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("adminTeam");
  const { main, mainLang, other, otherLang } = useNames()(section);
  const about = useOwnText()(section.description_km, section.description_en);
  return (
    <li className="team-row team-row--section">
      <div>
        <div className="ppl-name" lang={mainLang}>{main}</div>
        {other && <div className="ppl-mail" lang={otherLang}>{other}</div>}
      </div>
      <div className="team-work">
        {about && <div className="ppl-mail">{about}</div>}
        {section.layout_variant && (
          <div className="ppl-mail">{t(`section.layouts.${section.layout_variant}`)}</div>
        )}
      </div>
      <div className="team-people">{people}</div>
      <div className="team-state">
        <span className={`adm-word ${visible ? "adm-word--ok" : "adm-word--wait"}`}>{visible ? t("public") : t("hiddenSection")}</span>
      </div>
      {canManage && (
        <div className="team-acts">
          <button type="button" className="adm-act" disabled={busy || first || !canReorder} onClick={() => onReorder("up")} aria-label={t("row.up", { name: main })}>
            <ArrowUp aria-hidden="true" />
          </button>
          <button type="button" className="adm-act" disabled={busy || last || !canReorder} onClick={() => onReorder("down")} aria-label={t("row.down", { name: main })}>
            <ArrowDown aria-hidden="true" />
          </button>
          <button
            type="button"
            className="adm-act"
            disabled={busy}
            onClick={onToggle}
            title={visible ? t("row.hideShort") : t("row.showShort")}
            aria-label={t(visible ? "row.hide" : "row.show", { name: main })}
          >
            {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </button>
          <button type="button" className="adm-act" disabled={busy} onClick={onEdit} aria-label={t("row.edit", { name: main })}>
            <Pencil aria-hidden="true" />
          </button>
          <button type="button" className="adm-act adm-act--danger" disabled={busy} onClick={onDelete} aria-label={t("section.deleteNamed", { name: main })}>
            <Trash2 aria-hidden="true" />
          </button>
        </div>
      )}
    </li>
  );
}
