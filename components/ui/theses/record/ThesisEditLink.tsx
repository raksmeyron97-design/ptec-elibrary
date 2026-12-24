"use client";

// Plain next/link, not the locale-aware one: /admin is outside the locale
// scheme and the i18n Link would prefix it with /km.
import NextLink from "next/link";
import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { BUTTON_QUIET } from "@/components/ui/record/styles";
import type { ThesisAccess } from "@/lib/theses/access";
import { useThesisAccess } from "./useThesisAccess";

/**
 * Staff only: a link to this thesis's admin edit page.
 *
 * The page is shared-cached, so the link cannot be decided by a server
 * session read. It is drawn when the private status route says the admin
 * registry's `theses.edit` policy would let this viewer in — the same question
 * the edit page's own guard asks — and is absent for everyone else.
 */
export default function ThesisEditLink({ id, recordAccess }: { id: string; recordAccess: ThesisAccess }) {
  const t = useTranslations("thesisDetail");
  const { canEdit } = useThesisAccess(id, recordAccess);
  if (!canEdit) return null;
  return (
    <NextLink
      href={`/admin/theses/edit/${id}`}
      className={`${BUTTON_QUIET} ml-auto shrink-0`}
    >
      <Pencil aria-hidden="true" />
      {t("editThesis")}
    </NextLink>
  );
}
