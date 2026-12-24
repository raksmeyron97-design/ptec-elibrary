"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/admin/kit";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { addUrlRedirect } from "@/app/actions/retired-urls";

/** A redirect by hand: the way back for one that was deleted by mistake. */
export default function AddRedirectForm() {
  const t = useTranslations("adminRetiredUrls");
  const toast = useToast();
  const router = useRouter();
  const allowed = useCan("books.retiredUrls.addRedirect");
  const [pending, startTransition] = useTransition();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const id = useId();
  if (!allowed) return null;

  function add(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await addUrlRedirect({ from, to });
      if (result.success) {
        toast.success(t("toast.redirectAdded"));
        setFrom("");
        setTo("");
        router.refresh();
      } else {
        toast.error(t(`errors.${result.code}`));
      }
    });
  }

  return (
    <form onSubmit={add} className="ebk-add" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{t("addRedirect.title")}</h2>
      <p>{t("addRedirect.hint")}</p>
      <div>
        <label>
          {t("addRedirect.from")}
          <input className="ebk-input" value={from} onChange={(e) => setFrom(e.target.value)} required placeholder="/subjects/…" />
        </label>
        <label>
          {t("addRedirect.to")}
          <input className="ebk-input" value={to} onChange={(e) => setTo(e.target.value)} required placeholder="/subjects/…" />
        </label>
        <button type="submit" className="adm-btn adm-btn--main" disabled={pending || !from.trim() || !to.trim()}>
          {t("addRedirect.submit")}
        </button>
      </div>
    </form>
  );
}
