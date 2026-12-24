"use client";

import { useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { ImageUp, X } from "lucide-react";
import { assignToInput } from "./files";

/** The cover of a book: the picture, "choose" and "remove". A picture can also
 *  be dropped on the row. Shared by the upload and the edit form. */
export default function CoverField({
  id,
  name,
  inputRef,
  src,
  detail,
  busy,
  onPick,
  onRemove,
}: {
  id: string;
  /** Give a name only where the form posts the file itself. */
  name?: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  src: string | null;
  /** Name and size of a newly chosen file, or its state. */
  detail?: React.ReactNode;
  busy: boolean;
  /** Null when the chooser came back empty. */
  onPick: (file: File | null) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("adminUpload.single");
  const [over, setOver] = useState(false);

  return (
    <div
      className="bkf-cover-row relative"
      data-over={over ? "" : undefined}
      onDragOver={(e) => {
        e.preventDefault();
        if (!busy) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const dropped = e.dataTransfer.files?.[0];
        if (busy || !dropped) return;
        assignToInput(inputRef.current, dropped);
        onPick(dropped);
      }}
    >
      <CoverBox src={src} alt={t("coverPreviewAlt")} empty={t("noCover")} />
      <div className="min-w-0">
        <p className="adm-title">{t("coverImage")}</p>
        <p className="adm-meta">{t("coverConstraints")}</p>
        {detail && <p className="adm-meta bkf-name">{detail}</p>}
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif"
          disabled={busy}
          onChange={(e) => onPick(e.target.files?.[0] ?? null)}
          className="af-file sr-only"
        />
        <div className="bkf-file-acts mt-1">
          <label htmlFor={id} className="adm-link bkf-pick" data-busy={busy ? "" : undefined}>
            <ImageUp aria-hidden="true" />
            {src ? t("clickReplaceCover") : t("clickSelectCover")}
          </label>
          {src && (
            <button type="button" onClick={onRemove} disabled={busy} className="adm-link">
              <X aria-hidden="true" />
              {t("removeCover")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** The picture itself, or a quiet box with a word in it. */
export function CoverBox({ src, alt, empty }: { src: string | null; alt: string; empty: string }) {
  return (
    <span className="bkf-cover">
      {src ? (
        <Image
          src={src}
          alt={alt}
          fill
          sizes="110px"
          className="object-cover"
          /* A file that was only just chosen has no address the optimiser can fetch. */
          unoptimized={src.startsWith("blob:")}
        />
      ) : (
        empty
      )}
    </span>
  );
}
