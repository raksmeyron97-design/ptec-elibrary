"use client";

/**
 * The homepage photos, by the place they take there.
 *
 * Reordering is native drag-and-drop plus a pair of arrows, which are the way
 * to do it by keyboard and on a phone. The order is saved at once, not behind
 * a "save" button: this list is the homepage order, so leaving the page should
 * not discard it. A failed save puts the old order back and says so.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { ExternalLink, Images, Plus } from "lucide-react";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import Figures from "@/components/admin/content/Figures";
import Popup from "@/components/admin/content/Popup";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { useLastTarget, useReturnFocus } from "@/components/admin/ebooks/useReturnFocus";
import { ConfirmDialog, EmptyState, PageHeader, PageTabs, useToast } from "@/components/admin/kit";
import {
  deletePhoto, togglePhotoActive, updatePhotoMetadata, updatePhotoOrder, uploadPhoto,
} from "@/app/actions/homepage-photos";
import { COLLAGE_SIZE, HOMEPAGE_PHOTO_LIMIT, PANEL_SIZE, RIBBON_MAX, RIBBON_MIN } from "@/lib/home/photos";
import { PHOTO_CATEGORIES, localizePhoto, type HomepagePhoto, type PhotoCategory } from "@/lib/types/homepage-photo";
import PhotoCard from "./PhotoCard";
import PhotoFormModal, { type PhotoFormValues } from "./PhotoFormModal";
import { moveTo, sectionsOf, stepPhoto, type SectionKey } from "./photo-order";

/** How many photos each place holds, and how few leave it to the homepage's own set. */
const PLACES = {
  collage: { size: COLLAGE_SIZE, min: COLLAGE_SIZE },
  panel: { size: PANEL_SIZE, min: PANEL_SIZE },
  ribbon: { size: RIBBON_MAX, min: RIBBON_MIN },
} as const;

type Tab = "all" | PhotoCategory | "hidden";

export default function HomepagePhotosClient({ photos }: { photos: HomepagePhoto[] }) {
  const t = useTranslations("adminHomepagePhotos");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const toast = useToast();
  const router = useRouter();
  /* Someone who may only read sees the photos as they will appear. Everything
     that changes them, dragging included, is one `write` capability, checked
     again by each action in app/actions/homepage-photos.ts. */
  const canManage = useCan("homepagePhotos.manage");

  const [list, setList] = useState(photos);
  const [tab, setTab] = useState<Tab>("all");
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [viewed, setViewed] = useState<HomepagePhoto | null>(null);
  const viewShown = useLastTarget(viewed);
  const [modal, setModal] = useState<{ mode: "create" } | { mode: "edit"; photo: HomepagePhoto } | null>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<HomepagePhoto | null>(null);
  useReturnFocus(confirmDelete !== null);
  const [, startTransition] = useTransition();

  // Follow the server component when router.refresh() renders it again.
  const [prevPhotos, setPrevPhotos] = useState(photos);
  if (prevPhotos !== photos) {
    setPrevPhotos(photos);
    setList(photos);
  }

  /** Shows the new order at once, then saves it. */
  function commitOrder(next: HomepagePhoto[]) {
    const previous = list;
    setList(next);
    setSavingOrder(true);
    startTransition(async () => {
      const result = await updatePhotoOrder(next.map((p) => p.id)).catch(() => ({ error: t("failed") }));
      setSavingOrder(false);
      if ("error" in result) {
        setList(previous);
        toast.error(result.error);
      } else {
        toast.success(t("orderUpdated"));
      }
    });
  }

  function drop(targetId: string) {
    const next = moveTo(list, list.findIndex((p) => p.id === dragId), list.findIndex((p) => p.id === targetId));
    setDragId(null);
    setOverId(null);
    if (dragId && next !== list) commitOrder(next);
  }

  function toggle(photo: HomepagePhoto) {
    setBusyId(photo.id);
    startTransition(async () => {
      const result = await togglePhotoActive(photo.id, !photo.is_active).catch(() => ({ error: t("failed") }));
      setBusyId(null);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setList((current) =>
        current.map((p) => (p.id === photo.id ? { ...p, is_active: !p.is_active } : p)),
      );
      toast.success(photo.is_active ? t("nowHidden") : t("nowVisible"));
    });
  }

  function submitModal(values: PhotoFormValues) {
    if (!modal) return;
    setModalBusy(true);
    setModalError(null);

    const payload = new FormData();
    payload.set("caption_km", values.caption_km);
    payload.set("caption_en", values.caption_en);
    payload.set("alt_text_km", values.alt_text_km);
    payload.set("alt_text_en", values.alt_text_en);
    payload.set("category", values.category);
    if (values.file) payload.set("file", values.file);

    startTransition(async () => {
      try {
        const result =
          modal.mode === "edit"
            ? await updatePhotoMetadata(modal.photo.id, payload)
            : await uploadPhoto(payload);
        if ("error" in result) {
          setModalError(result.error);
          return;
        }
        setModal(null);
        toast.success(modal.mode === "edit" ? t("changesSaved") : t("uploadSuccess"));
        // The server component owns the list; refetch rather than guessing the
        // row the database just generated (id, order, derived dimensions).
        router.refresh();
      } catch (err) {
        setModalError(err instanceof Error ? err.message : t("failed"));
      } finally {
        setModalBusy(false);
      }
    });
  }

  function remove() {
    const photo = confirmDelete;
    if (!photo) return;
    setBusyId(photo.id);
    startTransition(async () => {
      try {
        const result = await deletePhoto(photo.id);
        setConfirmDelete(null);
        if ("error" in result) {
          toast.error(result.error);
          return;
        }
        setList((current) => current.filter((p) => p.id !== photo.id));
        toast.success(t("deleted"));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("failed"));
      } finally {
        setBusyId(null);
      }
    });
  }

  const { sections, slots } = sectionsOf(list);
  const placed = sections.collage.length + sections.panel.length + sections.ribbon.length;
  const inCategory = (category: PhotoCategory) => list.filter((p) => p.category === category);
  const titleOf = (photo: HomepagePhoto) => {
    const { caption, alt } = localizePhoto(photo, locale);
    return caption || alt || t("noCaption");
  };
  const placeOf = (photo: HomepagePhoto) => {
    const at = slots.get(photo.id);
    const place = !at ? t("inactive") : at.slot === "unused" ? t("slotUnused") : t(at.slot === "collage" ? "slotCollage" : at.slot === "panel" ? "slotPanel" : "slotRibbon", { n: at.n });
    return `${place}, ${t(`categories.${photo.category}`)}`;
  };
  function openForm(next: NonNullable<typeof modal>) {
    setModalError(null);
    setModal(next);
  }

  const grid = (items: HomepagePhoto[], ordered = true) => (
    <ul className="ct-shots">
      {items.map((photo) => {
        const sortable = ordered && photo.is_active;
        const earlier = canManage && sortable ? stepPhoto(list, photo.id, -1) : null;
        const later = canManage && sortable ? stepPhoto(list, photo.id, 1) : null;
        return (
          <PhotoCard
            key={photo.id}
            photo={photo}
            title={titleOf(photo)}
            place={placeOf(photo)}
            canManage={canManage}
            busy={busyId === photo.id}
            ordered={sortable}
            savingOrder={savingOrder}
            drag={
              canManage && sortable
                ? {
                    "data-over": (overId === photo.id && dragId !== photo.id) || undefined,
                    "data-dragged": dragId === photo.id || undefined,
                    onDragStart: () => setDragId(photo.id),
                    onDragEnd: () => { setDragId(null); setOverId(null); },
                    onDragOver: (e) => { if (dragId) { e.preventDefault(); setOverId(photo.id); } },
                    onDrop: (e) => { e.preventDefault(); drop(photo.id); },
                  }
                : undefined
            }
            actions={{
              onOpen: () => setViewed(photo),
              onEarlier: earlier ? () => commitOrder(earlier) : undefined,
              onLater: later ? () => commitOrder(later) : undefined,
              onToggle: () => toggle(photo),
              onEdit: () => openForm({ mode: "edit", photo }),
              onDelete: () => setConfirmDelete(photo),
            }}
          />
        );
      })}
    </ul>
  );

  const section = (key: SectionKey) => {
    const items = sections[key];
    const place = key in PLACES ? PLACES[key as keyof typeof PLACES] : null;
    if (!place && items.length === 0) return null;
    return (
      <section key={key} className="ct-shot-section" aria-labelledby={`photos-${key}`}>
        <h2 id={`photos-${key}`} className="af-h">
          {t(`sections.${key}`)}
          <span className="ct-gold">{place ? t("filled", { count: items.length, total: place.size }) : nf.format(items.length)}</span>
        </h2>
        <p className="af-sub">{place && items.length === 0 ? t(`sectionEmpty.${key}`, { min: place.min }) : t(`sectionNote.${key}`)}</p>
        {items.length > 0 && grid(items)}
      </section>
    );
  };

  const shown = tab === "hidden" ? sections.hidden : tab === "all" ? list : inCategory(tab);

  return (
    <div className="adm-page ct-page">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <>
            {canManage && (
              <button type="button" className="ct-add" onClick={() => openForm({ mode: "create" })}>
                <Plus aria-hidden="true" /> {t("addPhoto")}
              </button>
            )}
            <a href="/" target="_blank" rel="noopener noreferrer" className="ct-band-link">
              <ExternalLink aria-hidden="true" /> {t("viewHomepage")}
            </a>
          </>
        }
      />
      <Figures
        figures={[
          { key: "total", label: t("statTotal"), value: nf.format(list.length), note: t("statTotalNote", { count: new Set(list.map((p) => p.category)).size }) },
          { key: "placed", label: t("statPlaced"), value: nf.format(placed), note: t("statPlacedNote", { count: HOMEPAGE_PHOTO_LIMIT }) },
          { key: "unused", label: t("statUnused"), value: nf.format(sections.unused.length), note: t("statUnusedNote") },
          { key: "hidden", label: t("statHidden"), value: nf.format(sections.hidden.length), note: t("statHiddenNote") },
        ]}
      />

      {list.length === 0 ? (
        <EmptyState icon={<Images />} title={t("emptyTitle")} description={t("emptyBody")} />
      ) : (
        <>
          <PageTabs
            label={t("category")}
            active={tab}
            onSelect={(key) => setTab(key as Tab)}
            tabs={[
              { key: "all", label: t("tabAll"), count: list.length },
              ...PHOTO_CATEGORIES.map((c) => ({ key: c, label: t(`categories.${c}`), count: inCategory(c).length })),
              { key: "hidden", label: t("statHidden"), count: sections.hidden.length },
            ]}
          />
          {/* Someone who cannot reorder needs no hint about it. */}
          {canManage && tab !== "hidden" && (
            <p className="ct-shot-hint" role="status">{savingOrder ? t("savingOrder") : t("dragToReorder")}</p>
          )}
          <div key={tab} className="adm-swap">
            {tab === "all" ? (
              (["collage", "panel", "ribbon", "unused", "hidden"] as const).map(section)
            ) : shown.length > 0 ? (
              <div className="ct-shot-section">{grid(shown, tab !== "hidden")}</div>
            ) : (
              <EmptyState icon={<Images />} title={t("noneHere")} />
            )}
          </div>
        </>
      )}

      <Popup open={viewed !== null} onClose={() => setViewed(null)} title={viewShown ? titleOf(viewShown) : ""} size="l">
        {viewShown && (
          <>
            <span className="ct-shot-large">
              <Image src={viewShown.public_url} alt={localizePhoto(viewShown, locale).alt} fill sizes="(max-width: 767px) 100vw, 892px" />
            </span>
            <dl className="ct-facts mt-5">
              <dt>{t("place")}</dt>
              <dd>{placeOf(viewShown)}</dd>
              {(viewShown.caption_km || viewShown.caption_en) && (
                <>
                  <dt>{t("caption")}</dt>
                  <dd>{[viewShown.caption_en, viewShown.caption_km].filter(Boolean).join(" · ")}</dd>
                </>
              )}
              <dt>{t("altLegend")}</dt>
              <dd>{[viewShown.alt_text_en, viewShown.alt_text_km].filter(Boolean).join(" · ") || "–"}</dd>
            </dl>
          </>
        )}
      </Popup>

      <PhotoFormModal
        target={modal ? { photo: modal.mode === "edit" ? modal.photo : null } : null}
        busy={modalBusy}
        error={modalError}
        onCancel={() => setModal(null)}
        onSubmit={submitModal}
      />

      <ConfirmDialog
        open={confirmDelete !== null}
        title={t("deleteTitle")}
        description={t("deleteConfirm")}
        hint={t("deleteHint")}
        confirmLabel={t("deletePhoto")}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={remove}
        busy={busyId !== null && confirmDelete?.id === busyId}
      />
    </div>
  );
}
