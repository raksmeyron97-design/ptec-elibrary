"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, ImagePlus, Star, Trash2, Undo2 } from "lucide-react";
import { Field } from "@/components/admin/kit/form";

export const MAX_IMAGES = 30;
export const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];

export type CoverItem =
  | { kind: "existing"; url: string; markedForRemoval: boolean; alt: string; isHero: boolean }
  | { kind: "new"; file: File; objectUrl: string; alt: string; isHero: boolean };

const srcOf = (item: CoverItem) => (item.kind === "existing" ? item.url : item.objectUrl);
const isRemoved = (item: CoverItem) => item.kind === "existing" && item.markedForRemoval;

/** The photos of a post: one large, with its description and actions, and the
 *  row of small ones below to choose from. */
export default function PostCoverUploader({
  items,
  onItemsChange,
  disabled,
  error,
  onError,
}: {
  items: CoverItem[];
  onItemsChange: (items: CoverItem[]) => void;
  disabled?: boolean;
  error?: string | null;
  onError: (message: string | null) => void;
}) {
  const t = useTranslations("adminPostForm.cover");
  const [picked, setPicked] = useState(0);
  const [over, setOver] = useState(false);
  const dragged = useRef<number | null>(null);

  const activeCount = items.filter((it) => !isRemoved(it)).length;
  const full = activeCount >= MAX_IMAGES;
  const index = Math.min(picked, items.length - 1);
  const current = items[index];

  function add(files: File[]) {
    if (!files.length) return;
    const added: CoverItem[] = [];
    const errors: string[] = [];
    for (const file of files) {
      if (!ALLOWED_TYPES.includes(file.type)) errors.push(t("errBadType", { name: file.name }));
      else if (file.size > MAX_FILE_SIZE) errors.push(t("errTooLarge", { name: file.name }));
      else if (activeCount + added.length >= MAX_IMAGES) {
        errors.push(t("errMaxImages", { max: MAX_IMAGES }));
        break;
      } else added.push({ kind: "new", file, objectUrl: URL.createObjectURL(file), alt: "", isHero: items.length === 0 && added.length === 0 });
    }
    onError(errors.length ? errors.join(" · ") : null);
    if (added.length) {
      onItemsChange([...items, ...added]);
      setPicked(items.length);
    }
  }

  const patch = (at: number, next: Partial<CoverItem>) =>
    onItemsChange(items.map((it, i) => (i === at ? ({ ...it, ...next } as CoverItem) : it)));

  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= items.length) return;
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    onItemsChange(next);
    setPicked(to);
  }

  function remove(at: number) {
    const item = items[at];
    if (item.kind === "existing") return patch(at, { markedForRemoval: !item.markedForRemoval });
    URL.revokeObjectURL(item.objectUrl);
    onItemsChange(items.filter((_, i) => i !== at));
  }

  const drop = {
    "data-over": over || undefined,
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: React.DragEvent) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      setOver(false);
      if (!disabled && !full) add(Array.from(e.dataTransfer.files));
    },
  };

  return (
    <div role="group" aria-label={t("label")} data-need="photo">
      <input
        type="file"
        id="cover-file-input"
        aria-label={t("uploadLabel")}
        accept={ALLOWED_TYPES.join(",")}
        multiple
        disabled={disabled || full}
        className="af-file sr-only"
        onChange={(e) => {
          add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      {!current ? (
        <label htmlFor="cover-file-input" className="af-drop ct-drop" {...drop}>
          <ImagePlus aria-hidden="true" />
          <b>{t("chooseOrDrop")}</b>
          <span>{t("hint", { max: MAX_IMAGES })}</span>
        </label>
      ) : (
        <div className="ct-photos">
          <figure className="ct-photo" data-removed={isRemoved(current) || undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={srcOf(current)} alt={current.alt || t("coverImageN", { n: index + 1 })} />
            {isRemoved(current) && <figcaption>{t("removed")}</figcaption>}
          </figure>

          <div className="ct-photo-row">
            {items.map((item, i) => (
              <button
                key={srcOf(item)}
                type="button"
                className="ct-photo-small"
                aria-pressed={i === index}
                aria-label={item.isHero ? t("isHeroN", { n: i + 1 }) : t("coverImageN", { n: i + 1 })}
                data-removed={isRemoved(item) || undefined}
                draggable={!disabled}
                onDragStart={() => { dragged.current = i; }}
                onDragOver={(e) => { if (dragged.current !== null) e.preventDefault(); }}
                onDrop={(e) => {
                  if (dragged.current === null) return;
                  e.preventDefault();
                  move(dragged.current, i);
                  dragged.current = null;
                }}
                onClick={() => setPicked(i)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={srcOf(item)} alt="" draggable={false} />
                {item.isHero && <Star fill="currentColor" aria-hidden="true" />}
              </button>
            ))}
            {!full && (
              <label htmlFor="cover-file-input" className="ct-photo-small ct-photo-add" title={t("addMore")} {...drop}>
                <ImagePlus aria-hidden="true" />
                <span className="sr-only">{t("addMore")}</span>
              </label>
            )}
          </div>

          <div className="ct-photo-acts">
            {!isRemoved(current) && (
              <button type="button" className="adm-link" disabled={disabled || current.isHero} onClick={() => onItemsChange(items.map((it, i) => ({ ...it, isHero: i === index })))}>
                <Star aria-hidden="true" fill={current.isHero ? "currentColor" : "none"} />
                {current.isHero ? t("heroCover") : t("setHero")}
              </button>
            )}
            <button type="button" className="adm-link" disabled={disabled} onClick={() => remove(index)}>
              {isRemoved(current) ? <Undo2 aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
              {isRemoved(current) ? t("undoRemove") : t("remove")}
            </button>
            {items.length > 1 && (
              <span className="ct-photo-move">
                <button type="button" className="adm-act" disabled={disabled || index === 0} aria-label={t("moveEarlier")} title={t("moveEarlier")} onClick={() => move(index, index - 1)}>
                  <ArrowLeft aria-hidden="true" />
                </button>
                <button type="button" className="adm-act" disabled={disabled || index === items.length - 1} aria-label={t("moveLater")} title={t("moveLater")} onClick={() => move(index, index + 1)}>
                  <ArrowRight aria-hidden="true" />
                </button>
              </span>
            )}
          </div>

          {!isRemoved(current) && (
            <Field label={t("altPlaceholder")}>
              {(p) => (
                <input
                  {...p}
                  type="text"
                  value={current.alt}
                  onChange={(e) => patch(index, { alt: e.target.value })}
                  onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
                  disabled={disabled}
                />
              )}
            </Field>
          )}
        </div>
      )}
      {error && <p className="af-error" role="alert">{error}</p>}
    </div>
  );
}
