"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Unlink } from "lucide-react";
import { ConfirmDialog, useToast } from "@/components/admin/kit";
import { unlinkCard } from "../actions";

export type LinkRow = {
  profileId: string;
  name: string | null;
  email: string | null;
  cardHint: string;
  /** Already written for the reader's language. */
  linkedAt: string;
  linkedBy: string | null;
};

export default function LinkedReaders({ rows }: { rows: LinkRow[] }) {
  const t = useTranslations("adminCatalog.cards");
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  // Kept while the dialog fades, so its text does not change on the way out.
  const [asked, setAsked] = useState<LinkRow | null>(null);
  const nameOf = (r: LinkRow) => r.name ?? r.email ?? t("noName");

  function unlink() {
    if (!asked) return;
    start(async () => {
      const r = await unlinkCard(asked.profileId).catch(() => null);
      setOpen(false);
      if (r?.ok) {
        toast.success(t("unlinked", { name: nameOf(asked) }));
        router.refresh();
      } else toast.error(t(`error.${r?.code ?? "unlinkFailed"}`));
    });
  }

  return (
    <>
      <table className="adm-table cat-readers">
        <caption className="sr-only">{t("linkedTitle")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("col.reader")}</th>
            <th scope="col">{t("col.card")}</th>
            <th scope="col">{t("col.linked")}</th>
            <th scope="col">
              <span className="sr-only">{t("col.actions")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.profileId}>
              <td>
                <div className="adm-title">{r.name ?? t("noName")}</div>
                <div className="adm-meta cat-code">{r.email ?? t("noEmail")}</div>
              </td>
              <td data-label={t("col.card")} className="cat-code">{r.cardHint}</td>
              <td data-label={t("col.linked")}>
                {r.linkedAt}
                {r.linkedBy && <div className="adm-meta">{r.linkedBy}</div>}
              </td>
              <td>
                <button
                  type="button"
                  className="adm-link"
                  disabled={pending}
                  aria-label={t("unlinkOf", { name: nameOf(r) })}
                  onClick={() => {
                    setAsked(r);
                    setOpen(true);
                  }}
                >
                  <Unlink aria-hidden="true" />
                  {t("unlink")}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ConfirmDialog
        open={open}
        title={t("unlinkTitle")}
        description={asked && t("unlinkBody", { name: nameOf(asked) })}
        confirmLabel={t("unlink")}
        busyLabel={t("unlinking")}
        busy={pending}
        onCancel={() => setOpen(false)}
        onConfirm={unlink}
      />
    </>
  );
}
