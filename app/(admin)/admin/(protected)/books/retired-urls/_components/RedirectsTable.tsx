"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { ConfirmDialog, useToast } from "@/components/admin/kit";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { deleteUrlRedirect } from "@/app/actions/retired-urls";
import { useLastTarget } from "@/components/admin/ebooks/useReturnFocus";

export type UIRedirect = {
  oldPath: string;
  targetPath: string | null;
  status: number;
  reason: string;
  createdLabel: string | null;
  /** Created by a person (a queue decision) rather than by a trigger. */
  byPerson: boolean;
};

/**
 * Every url_redirects row, for admins only: the reason is private (it can say
 * rights_removal). Deleting a row makes its address answer 404 again.
 */
export default function RedirectsTable({ rows, canDelete }: { rows: UIRedirect[]; canDelete: boolean }) {
  const t = useTranslations("adminRetiredUrls");
  const toast = useToast();
  const router = useRouter();
  const allowed = useCan("books.retiredUrls.deleteRedirect") && canDelete;
  const [target, setTarget] = useState<UIRedirect | null>(null);
  const shown = useLastTarget(target);
  const [pending, startTransition] = useTransition();

  function confirmDelete() {
    if (!target) return;
    const path = target.oldPath;
    startTransition(async () => {
      const result = await deleteUrlRedirect({ path });
      setTarget(null);
      if (result.success) {
        toast.success(t("toast.redirectDeleted"));
        router.refresh();
      } else {
        toast.error(t(`errors.${result.code}`));
      }
    });
  }

  return (
    <>
      <table className="adm-table ebk-urls">
        <caption className="sr-only">{t("tabs.redirects")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("columns.from")}</th>
            <th scope="col">{t("columns.answer")}</th>
            <th scope="col">{t("columns.reason")}</th>
            <th scope="col">{t("columns.created")}</th>
            {allowed && (
              <th scope="col">
                <span className="sr-only">{t("columns.actions")}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.oldPath}>
              <td className="ebk-path" dir="auto">{r.oldPath}</td>
              <td data-label={t("columns.answer")} className="ebk-answer">
                {r.status === 410 ? t("answer.gone") : `301 → ${r.targetPath}`}
              </td>
              <td data-label={t("columns.reason")}>{t.has(`reason.${r.reason}`) ? t(`reason.${r.reason}`) : r.reason}</td>
              <td data-label={t("columns.created")} className="ebk-soft">
                {[r.createdLabel, r.byPerson ? t("createdBy.person") : t("createdBy.system")].filter(Boolean).join(" · ")}
              </td>
              {allowed && (
                <td>
                  <button
                    type="button"
                    className="adm-act adm-act--danger"
                    aria-label={`${t("actions.delete")}: ${r.oldPath}`}
                    title={t("actions.delete")}
                    disabled={pending}
                    onClick={() => setTarget(r)}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <ConfirmDialog
        open={target !== null}
        tone="danger"
        title={t("deleteDialog.title")}
        description={t("deleteDialog.body", { path: shown?.oldPath ?? "" })}
        confirmLabel={t("deleteDialog.confirm")}
        busy={pending}
        onCancel={() => setTarget(null)}
        onConfirm={confirmDelete}
      />
    </>
  );
}
