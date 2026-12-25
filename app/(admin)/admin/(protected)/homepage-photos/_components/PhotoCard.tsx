"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Pencil, Trash2 } from "lucide-react";
import ActionMenu from "@/components/admin/content/ActionMenu";
import type { HomepagePhoto } from "@/lib/types/homepage-photo";

export type PhotoCardActions = {
  onOpen: () => void;
  /** Missing at the end of the row, and where the order does not matter. */
  onEarlier?: () => void;
  onLater?: () => void;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
};

export default function PhotoCard({
  photo,
  title,
  place,
  canManage,
  busy,
  ordered,
  savingOrder,
  drag,
  actions,
}: {
  photo: HomepagePhoto;
  title: string;
  place: string;
  canManage: boolean;
  busy: boolean;
  ordered: boolean;
  savingOrder: boolean;
  drag?: React.HTMLAttributes<HTMLLIElement> & { "data-over"?: boolean; "data-dragged"?: boolean };
  actions: PhotoCardActions;
}) {
  const t = useTranslations("adminHomepagePhotos");
  const eye = photo.is_active
    ? { label: t("hide"), named: t("hideFor", { title }), icon: EyeOff }
    : { label: t("show"), named: t("showFor", { title }), icon: Eye };
  const Toggle = eye.icon;

  return (
    <li className="ct-shot" draggable={canManage && ordered} aria-busy={busy || undefined} data-off={!photo.is_active || undefined} {...drag}>
      <button type="button" className="ct-shot-photo" onClick={actions.onOpen} aria-label={t("openFor", { title })}>
        <Image src={photo.public_url} alt="" fill sizes="(max-width: 767px) 120px, (max-width: 1100px) 33vw, 25vw" draggable={false} />
      </button>
      <div className="ct-shot-text">
        <p className="adm-title" dir="auto">{title}</p>
        <p className="adm-meta">{place}</p>
      </div>
      {canManage && (
        <div className="ct-shot-acts">
          {ordered && (
            <span className="ct-shot-move">
              <button type="button" className="adm-act" disabled={!actions.onEarlier || savingOrder} onClick={actions.onEarlier} aria-label={t("earlierFor", { title })} title={t("moveUp")}>
                <ArrowLeft aria-hidden="true" />
              </button>
              <button type="button" className="adm-act" disabled={!actions.onLater || savingOrder} onClick={actions.onLater} aria-label={t("laterFor", { title })} title={t("moveDown")}>
                <ArrowRight aria-hidden="true" />
              </button>
            </span>
          )}
          <button type="button" className="adm-act ct-wide" disabled={busy} onClick={actions.onToggle} aria-label={eye.named} title={eye.label}>
            <Toggle aria-hidden="true" />
          </button>
          <button type="button" className="adm-act ct-wide" onClick={actions.onEdit} aria-label={t("editFor", { title })} title={t("editPhoto")}>
            <Pencil aria-hidden="true" />
          </button>
          <button type="button" className="adm-act adm-act--danger ct-wide" disabled={busy} onClick={actions.onDelete} aria-label={t("deleteFor", { title })} title={t("deletePhoto")}>
            <Trash2 aria-hidden="true" />
          </button>
          <span className="ct-narrow">
            <ActionMenu
              label={t("menuFor", { title })}
              busy={busy}
              groups={[
                [
                  { key: "edit", label: t("editPhoto"), icon: Pencil, run: actions.onEdit },
                  { key: "toggle", label: eye.label, icon: Toggle, run: actions.onToggle },
                ],
                [{ key: "delete", label: t("deletePhoto"), icon: Trash2, danger: true, run: actions.onDelete }],
              ]}
            />
          </span>
        </div>
      )}
    </li>
  );
}
