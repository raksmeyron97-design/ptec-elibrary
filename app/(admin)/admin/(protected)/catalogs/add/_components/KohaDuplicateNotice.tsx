"use client";
// Koha's own check found a record like this one. Nothing was saved; the
// librarian decides which it is, and the decision travels with the next submit.

import Link from "next/link";
import { useTranslations } from "next-intl";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/admin/kit/form";
import type { KohaDuplicate } from "../../actions";

export default function KohaDuplicateNotice({
  dup,
  busy,
  onUseKoha,
  onCreateAnyway,
}: {
  dup: KohaDuplicate;
  busy: boolean;
  onUseKoha: (biblioId: number) => void;
  onCreateAnyway: () => void;
}) {
  const tk = useTranslations("adminCatalog.koha");
  const { biblioId } = dup;
  return (
    <div role="alert" className="af-note af-note--wait">
      <p className="af-note-title">{tk("dupTitle")}</p>
      {dup.possiblyOurs && <p>{tk("dupPossiblyOurs")}</p>}
      <p>
        {biblioId !== null ? tk("dupRecord", { id: biblioId }) : tk("dupNoId")}
        {dup.title && <> <b>{dup.title}</b></>}
        {dup.author && <> · {dup.author}</>}
      </p>
      <div className="ccf-acts">
        {dup.existingBookId && (
          <Link href={`/admin/catalogs/edit/${dup.existingBookId}`} className={BTN_SECONDARY}>{tk("dupOpenElibrary")}</Link>
        )}
        {dup.recordUrl && (
          <a href={dup.recordUrl} target="_blank" rel="noopener noreferrer" className={BTN_SECONDARY}>{tk("openInKoha")}</a>
        )}
        {!dup.existingBookId && biblioId !== null && (
          <button type="button" disabled={busy} className={dup.possiblyOurs ? BTN_PRIMARY : BTN_SECONDARY} onClick={() => onUseKoha(biblioId)}>
            {tk("dupUseKoha")}
          </button>
        )}
        <button type="button" disabled={busy} className={BTN_SECONDARY} onClick={onCreateAnyway}>{tk("dupCreateAnyway")}</button>
      </div>
      <p className="adm-meta">{tk("dupOverrideNote")}</p>
    </div>
  );
}
