"use client";
// components/admin/catalogs/CatalogCoverField.tsx
//
// "Book cover" section of the catalog add/edit forms. Three sources:
//   1. Upload to PTEC Storage  — file rides the form's FormData (cover_file);
//      the server action validates, re-encodes and pushes it to Zima Storage
//      when the book is saved, so an abandoned form never orphans a file.
//   2. External image URL      — hotlinked https URL (legacy behavior).
//   3. Auto-generated cover    — cover_url null; readers see GeneratedBookCover.
//   4. Found cover (import)    — offered only when Add by ISBN found one. The
//      browser sees it through /api/admin/catalogs/cover-preview; on save the
//      server fetches it and stores it like an upload (lib/isbn/cover-source.ts).
//
// The component only emits form fields (cover_mode, cover_file, cover_url) —
// no network calls of its own, and no storage credentials anywhere near it.

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ImageUp } from "lucide-react";
import GeneratedBookCover from "@/components/ui/books/GeneratedBookCover";
import { Field, FormSection, BTN_DANGER, BTN_QUIET, BTN_SECONDARY, ERROR_CLASS } from "@/components/admin/kit/form";
import { isSafeImageSrc } from "@/lib/safe-image-src";
import {
  COVER_ACCEPT_ATTR,
  COVER_MAX_BYTES,
  COVER_MIN_WIDTH,
  COVER_MIN_HEIGHT,
  sniffImageType,
  type CoverSource,
} from "@/lib/catalog-cover-shared";
import { isAllowedCoverSource } from "@/lib/isbn/cover-source";

type Segment = "upload" | "external" | "generated" | "import";

type Props = {
  /** Saved cover URL (edit form) or null (add form / no cover). */
  initialCoverUrl: string | null;
  /** Derived server-side: "storage" | "external" | "generated". */
  initialSource: CoverSource;
  /** Live values that drive the generated-cover preview. */
  title: string;
  author?: string | null;
  category?: string | null;
  disabled?: boolean;
  /** Fired on interactions that don't bubble a form onChange (segment switch,
   *  drag-drop, remove) — lets the edit wizard flip its dirty flag. */
  onChanged?: () => void;
  /** A cover Add by ISBN found (an allow-listed source URL). Offers a fourth option, preselected. */
  importFrom?: string | null;
  /** The cover as it stands now, for a preview elsewhere on the page. Null: the generated one. */
  onPreview?: (src: string | null) => void;
  /** What the server said about the cover. */
  error?: string;
};

type SelectedFile = { file: File; objectUrl: string; width: number; height: number };

/** Decode an image client-side to get its intrinsic dimensions. */
function readImageSize(objectUrl: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = objectUrl;
  });
}

export default function CatalogCoverField({
  initialCoverUrl,
  initialSource,
  title,
  author,
  category,
  disabled = false,
  onChanged,
  importFrom = null,
  onPreview,
  error,
}: Props) {
  const t = useTranslations("adminCatalogCover");
  const uid = useId();

  const importSource = isAllowedCoverSource(importFrom) ? importFrom : null;
  const [segment, setSegment] = useState<Segment>(
    importSource ? "import" : initialSource === "storage" ? "upload" : initialSource === "external" ? "external" : "upload",
  );
  const [importBroken, setImportBroken] = useState(false);
  const [selected, setSelected] = useState<SelectedFile | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [externalUrl, setExternalUrl] = useState(initialSource === "external" ? initialCoverUrl ?? "" : "");
  const [externalBroken, setExternalBroken] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Revoke the object URL of a replaced/removed selection.
  useEffect(() => () => { if (selected) URL.revokeObjectURL(selected.objectUrl); }, [selected]);

  // Catch external preview images that failed before hydration.
  const brokenProbeRef = useCallback((node: HTMLImageElement | null) => {
    if (node && node.complete && node.naturalWidth === 0) setExternalBroken(true);
  }, []);

  const hasStoredCover = initialSource === "storage" && !!initialCoverUrl;

  // What the server is asked to do on save.
  const coverMode: string =
    segment === "import"
      ? "import"
      : segment === "generated"
      ? initialSource === "generated" ? "keep" : "generated"
      : segment === "external"
        ? "external"
        : selected
          ? "upload"
          : "keep";

  async function acceptFile(file: File) {
    setFileError(null);

    if (file.size === 0) { setFileError(t("errUnreadable")); return; }
    if (file.size > COVER_MAX_BYTES) { setFileError(t("errTooLarge")); return; }

    // Sniff real magic bytes — same check the server repeats authoritatively.
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (!sniffImageType(head)) { setFileError(t("errBadType")); clearFileInput(); return; }

    const objectUrl = URL.createObjectURL(file);
    const size = await readImageSize(objectUrl);
    if (!size) {
      URL.revokeObjectURL(objectUrl);
      setFileError(t("errUnreadable"));
      clearFileInput();
      return;
    }
    if (size.width < COVER_MIN_WIDTH || size.height < COVER_MIN_HEIGHT) {
      URL.revokeObjectURL(objectUrl);
      setFileError(t("errTooSmall"));
      clearFileInput();
      return;
    }

    if (selected) URL.revokeObjectURL(selected.objectUrl);
    setSelected({ file, objectUrl, ...size });
    onChanged?.();
  }

  function clearFileInput() {
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function removeSelection() {
    if (selected) URL.revokeObjectURL(selected.objectUrl);
    setSelected(null);
    setFileError(null);
    clearFileInput();
    onChanged?.();
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    if (disabled) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    // Mirror the drop into the real input so the file submits with the form.
    if (fileInputRef.current) {
      const dt = new DataTransfer();
      dt.items.add(file);
      fileInputRef.current.files = dt.files;
    }
    void acceptFile(file);
  }

  const choices: [Segment, string][] = [
    ["upload", t("modeUpload")],
    ["external", t("modeExternal")],
    ["generated", t("modeGenerated")],
  ];
  if (importSource) choices.unshift(["import", t("modeImport")]);

  // Bound once and reused at both the isSafeImageSrc() check and the <img
  // src>: re-evaluating `selected.objectUrl` / `externalUrl.trim()`
  // separately at each site is still behaviorally correct, but it is two
  // unrelated property/method-call expressions rather than one tracked
  // value, which is what let a real (though narrow) js/xss-through-dom
  // finding through — CodeQL's flow analysis couldn't tell the sink was the
  // same value the guard had just checked.
  const selectedObjectUrl = selected?.objectUrl ?? null;
  const trimmedExternalUrl = externalUrl.trim();

  const externalSrc = !externalBroken && isSafeImageSrc(trimmedExternalUrl) ? trimmedExternalUrl : null;
  const importSrc = importSource && !importBroken ? `/api/admin/catalogs/cover-preview?src=${encodeURIComponent(importSource)}` : null;

  const previewSrc =
    segment === "import" ? importSrc
    : segment === "external" ? externalSrc
    : segment === "upload" ? selectedObjectUrl ?? (hasStoredCover ? initialCoverUrl : null)
    : null;
  useEffect(() => {
    onPreview?.(previewSrc);
    // Only a different picture is news, not a new callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewSrc]);

  const generated = <GeneratedBookCover title={title || t("untitled")} author={author} category={category} variant="card" />;

  return (
    <FormSection title={t("label")}>
      {/* What the server action is asked to do. */}
      <input type="hidden" name="cover_mode" value={coverMode} />

      <fieldset className="ccf-modes" disabled={disabled}>
        <legend className="sr-only">{t("modeGroupLabel")}</legend>
        {choices.map(([key, label]) => (
          <label key={key} className="af-choice">
            <input
              type="radio"
              name={`${uid}-cover-source`}
              checked={segment === key}
              onChange={() => {
                setSegment(key);
                setFileError(null);
                onChanged?.();
              }}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>

      {/* ── A cover the ISBN lookup found ── */}
      {importSource && (
        <div hidden={segment !== "import"}>
          <input type="hidden" name="cover_import_url" value={importSource} />
          <div className="ccf-pick" aria-live="polite">
            <div className="ccf-cover">
              {importSrc ? (
                // Same-origin proxy, so the CSP never sees the provider's host.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={importSrc} alt={t("coverPreviewAlt")} onError={() => setImportBroken(true)} />
              ) : (
                generated
              )}
            </div>
            <div>
              <p>{t("importInfo")}</p>
              {importBroken && <p role="alert" className={ERROR_CLASS}>{t("importBroken")}</p>}
            </div>
          </div>
        </div>
      )}

      {/* ── Upload ── */}
      <div hidden={segment !== "upload"}>
        <div className="ccf-pick">
          {(selectedObjectUrl || hasStoredCover) && (
            <div className="ccf-cover">
              {isSafeImageSrc(selectedObjectUrl) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={selectedObjectUrl} alt={t("coverPreviewAlt")} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={initialCoverUrl!} alt={t("coverPreviewAlt")} />
              )}
            </div>
          )}
          <div>
            {/* The real input stays mounted, inside the form, whatever source is
                chosen: a picked file survives a change of mind, and cover_mode
                decides whether the server uses it. */}
            <input
              ref={fileInputRef}
              id={`${uid}-cover-file`}
              name="cover_file"
              type="file"
              accept={COVER_ACCEPT_ATTR}
              disabled={disabled}
              aria-label={t("dropHere")}
              className="af-file sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void acceptFile(file);
              }}
            />
            {selected ? (
              <>
                <p className="adm-title">{selected.file.name}</p>
                <p className="adm-meta">
                  {(selected.file.size / 1024 / 1024).toFixed(2)} MB · {selected.width}×{selected.height}px
                </p>
                <p className="adm-meta">{t("uploadOnSave")}</p>
                {hasStoredCover && <p className="af-note af-note--wait mt-3">{t("replaceOnSaveNote")}</p>}
                <div className="ccf-acts">
                  <button type="button" disabled={disabled} onClick={() => fileInputRef.current?.click()} className={BTN_SECONDARY}>
                    {t("replace")}
                  </button>
                  <button type="button" disabled={disabled} onClick={removeSelection} className={BTN_DANGER}>
                    {t("removeSelection")}
                  </button>
                </div>
              </>
            ) : (
              <label
                htmlFor={`${uid}-cover-file`}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
                data-over={dragOver ? "" : undefined}
                className="af-drop"
              >
                <ImageUp aria-hidden="true" />
                <b>{t("dropHere")}</b>
                <span>{t("orBrowse")}</span>
                <span>{t("constraints")}</span>
                {hasStoredCover && <span>{t("keepCurrentHint")}</span>}
              </label>
            )}
            <div aria-live="polite">
              {fileError && <p role="alert" className={ERROR_CLASS}>{fileError}</p>}
            </div>
          </div>
        </div>
      </div>

      {/* ── An address on another site ── */}
      <div hidden={segment !== "external"}>
        <div className="ccf-pick" aria-live="polite">
          {externalSrc && (
            <div className="ccf-cover">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img ref={brokenProbeRef} src={externalSrc} alt={t("coverPreviewAlt")} onError={() => setExternalBroken(true)} />
            </div>
          )}
          <div>
            <Field label={t("externalLabel")} hint={t("externalHelp")} error={externalBroken && trimmedExternalUrl ? t("urlBroken") : undefined}>
              {(p) => (
                <span className="ccf-line">
                  <input
                    {...p}
                    name="cover_url"
                    type="url"
                    value={externalUrl}
                    disabled={disabled}
                    placeholder="https://…"
                    onChange={(e) => {
                      let next = e.target.value;
                      const match = next.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
                      if (match) next = `https://lh3.googleusercontent.com/d/${match[1]}`;
                      setExternalUrl(next);
                      setExternalBroken(false); // re-probe the new URL
                    }}
                  />
                  {externalUrl && (
                    <button type="button" disabled={disabled} onClick={() => { setExternalUrl(""); onChanged?.(); }} className={BTN_QUIET}>
                      {t("clearUrl")}
                    </button>
                  )}
                </span>
              )}
            </Field>
          </div>
        </div>
      </div>

      {/* ── Generated ── */}
      <div hidden={segment !== "generated"}>
        <div className="ccf-pick">
          <div className="ccf-cover">{generated}</div>
          <div>
            <p>{t("generatedInfo")}</p>
            {hasStoredCover && <p role="alert" className="af-note af-note--wait mt-3">{t("deleteOnSaveWarning")}</p>}
          </div>
        </div>
      </div>

      {error && (
        <div data-invalid="true">
          <p role="alert" tabIndex={-1} className={ERROR_CLASS}>{error}</p>
        </div>
      )}
    </FormSection>
  );
}
