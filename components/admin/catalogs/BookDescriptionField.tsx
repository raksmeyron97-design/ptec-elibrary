"use client";
// components/admin/catalogs/BookDescriptionField.tsx
//
// "About this book / Description" on the catalogue add and edit forms, with a
// "Fetch from publisher link" bar: paste the publisher's page, and its "About
// this book" text lands in the field (publisher-actions.ts). Nothing is saved
// until the form is; a description already in the field is replaced only
// after the librarian confirms.
//
// The textarea stays uncontrolled and named `description`, so the form's own
// save path — and Fetch by ISBN, which fills it by name — are unchanged. The
// link input has NO name: it is a tool, not a field, and never submits.

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Field, ButtonBusy, BTN_SECONDARY, INPUT_CLASS, LABEL_CLASS, TEXTAREA_CLASS } from "@/components/admin/kit/form";
import { ConfirmDialog } from "@/components/admin/kit";
import { fetchPublisherDescription, type PublisherDescriptionResult } from "@/app/(admin)/admin/(protected)/catalogs/publisher-actions";

type Fetched = Extract<PublisherDescriptionResult, { ok: true }>;

const looksLikeLink = (v: string) => /^https?:\/\/[^\s/]+\.[^\s/]+/i.test(v.trim());

export default function BookDescriptionField({
  defaultValue,
  error,
  disabled,
  onChanged,
  onFetchedApplied,
}: {
  defaultValue?: string | null;
  error?: string;
  disabled?: boolean;
  /** A value set by the fetch fires no form change event — this marks the form dirty. */
  onChanged?: () => void;
  /** A fetched description was put in the field: where it came from (provenance; re-checked on the server). */
  onFetchedApplied?: (fetched: { description: string; source: "publisher" | "crossref"; host: string }) => void;
}) {
  const t = useTranslations("adminCatalog.form");
  const tp = useTranslations("adminCatalog.publisherFetch");
  const linkId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok"; fetched: Fetched } | { kind: "error"; message: string } | null>(null);
  const [pending, setPending] = useState<Fetched | null>(null);

  function apply(fetched: Fetched) {
    if (textareaRef.current) textareaRef.current.value = fetched.description;
    setStatus({ kind: "ok", fetched });
    setPending(null);
    onChanged?.();
    onFetchedApplied?.({ description: fetched.description, source: fetched.source === "crossref" ? "crossref" : "publisher", host: fetched.host });
  }

  async function run() {
    if (inFlight.current || !looksLikeLink(link)) return;
    inFlight.current = true;
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetchPublisherDescription(link);
      if (!res.ok) {
        setStatus({ kind: "error", message: tp(`err.${res.error}`) });
        return;
      }
      const current = textareaRef.current?.value.trim() ?? "";
      if (!current) apply(res);
      else if (current === res.description.trim()) setStatus({ kind: "ok", fetched: res });
      else setPending(res);
    } catch {
      setStatus({ kind: "error", message: tp("err.unreachable") });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="af-fields">
      <Field label={t("aboutBook")} htmlFor="f-description" error={error} hint={t("aboutBookHint")}>
        {(p) => (
          <textarea
            {...p}
            ref={textareaRef}
            className={`${TEXTAREA_CLASS} resize-y`}
            name="description"
            rows={7}
            defaultValue={defaultValue ?? ""}
            placeholder={t("aboutBookPlaceholder")}
          />
        )}
      </Field>

      <div>
        <label htmlFor={linkId} className={LABEL_CLASS}>{tp("label")}</label>
        <div className="ccf-line">
          <input
            id={linkId}
            type="url"
            inputMode="url"
            autoComplete="off"
            value={link}
            disabled={disabled || busy}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              // Enter here means "fetch", never "save the whole form".
              if (e.key === "Enter") {
                e.preventDefault();
                void run();
              }
            }}
            placeholder={tp("placeholder")}
            className={INPUT_CLASS}
          />
          <button type="button" onClick={() => void run()} disabled={disabled || busy || !looksLikeLink(link)} className={BTN_SECONDARY}>
            {busy ? <ButtonBusy label={tp("fetching")} /> : tp("fetch")}
          </button>
        </div>
        <div aria-live="polite">
          {status?.kind === "ok" && (
            <div className="af-note af-note--ok mt-3">
              <p>{tp("fetched", { host: status.fetched.host, source: tp(`source.${status.fetched.source}`) })}</p>
              {status.fetched.truncated && <p className="ccf-wait">{tp("truncated")}</p>}
            </div>
          )}
          {status?.kind === "error" && <p role="alert" className="af-note af-note--wait mt-3">{status.message}</p>}
        </div>
      </div>

      <ConfirmDialog
        open={pending !== null}
        tone="brand"
        title={tp("replaceTitle")}
        description={
          pending && (
            <span className="block space-y-2">
              <span className="block">{tp("replaceBody", { host: pending.host })}</span>
              <span className="block max-h-60 overflow-y-auto whitespace-pre-line border-s-2 border-divider ps-3 text-text-body">
                {pending.description}
              </span>
            </span>
          )
        }
        confirmLabel={tp("replaceConfirm")}
        onCancel={() => setPending(null)}
        onConfirm={() => pending && apply(pending)}
      />
    </div>
  );
}
