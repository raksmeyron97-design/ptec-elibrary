"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";

import { mergePublicationAuthors } from "@/app/actions/authors";
import Popup from "@/components/admin/content/Popup";
import { BTN_DANGER, BTN_QUIET, ButtonBusy, FormSelect } from "@/components/admin/kit/form";
import type { AdminAuthorRow } from "@/lib/authors/admin";

/**
 * Merge one author record into another.
 *
 * Not a ConfirmDialog: that asks yes or no, and this asks which of the two is
 * kept. Getting it backwards deletes the wrong profile, so the popup says what
 * happens to each before the button works. The credits move first, then the
 * source is deleted (see mergePublicationAuthors), so no byline is lost.
 */
export default function MergeAuthorsDialog({
  open,
  source,
  candidates,
  onDone,
  onCancel,
}: {
  open: boolean;
  /** The record being merged away: it will not exist afterwards. */
  source: AdminAuthorRow;
  candidates: AdminAuthorRow[];
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("adminArticles.authors");
  // The likely duplicate is chosen already when the list found one.
  const [targetId, setTargetId] = useState(source.duplicateOf[0] ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const options = useMemo(() => {
    const likely = (author: AdminAuthorRow) => (source.duplicateOf.includes(author.id) ? 0 : 1);
    return candidates
      .filter((author) => author.id !== source.id)
      .sort((a, b) => likely(a) - likely(b) || a.full_name.localeCompare(b.full_name));
  }, [candidates, source]);
  const target = options.find((author) => author.id === targetId);

  async function run() {
    if (!target || busy) return;
    setBusy(true);
    setError("");
    const result = await mergePublicationAuthors(source.id, target.id);
    setBusy(false);
    if (!result.success) {
      setError(result.error ?? t("mergeFailed"));
      return;
    }
    onDone(t("merged", { from: source.full_name, into: target.full_name, count: result.moved ?? 0 }));
  }

  return (
    <Popup
      open={open}
      onClose={onCancel}
      title={t("mergeTitle")}
      size="s"
      busy={busy}
      foot={
        <>
          <button type="button" className={BTN_QUIET} disabled={busy} onClick={onCancel}>
            {t("cancel")}
          </button>
          <button type="button" className={BTN_DANGER} disabled={!target || busy} onClick={run}>
            {busy ? <ButtonBusy label={t("mergeBusy")} /> : t("mergeConfirm")}
          </button>
        </>
      }
    >
      <p>{t("mergeIntro")}</p>
      <dl className="ct-facts mt-4">
        <div>
          <dt>{t("mergeAway")}</dt>
          <dd>
            {source.full_name}, {t("credits", { count: source.publicationCount })}
            {source.slug && <span className="adm-meta block">/authors/{source.slug}</span>}
          </dd>
        </div>
      </dl>
      <div className="mt-5">
        <FormSelect
          name=""
          label={t("mergeKeep")}
          placeholder={t("mergeChoose")}
          value={targetId}
          onChange={setTargetId}
          options={options.map((author) => ({
            value: author.id,
            label: [author.full_name, author.affiliation_name, t("credits", { count: author.publicationCount }), source.duplicateOf.includes(author.id) && t("mergeLikely")]
              .filter(Boolean)
              .join(", "),
          }))}
        />
      </div>
      {target && <p className="ct-warn mt-4">{t("mergeWarning", { count: source.publicationCount })}</p>}
      {error && (
        <p role="alert" className="ct-red mt-4">
          {error}
        </p>
      )}
    </Popup>
  );
}
