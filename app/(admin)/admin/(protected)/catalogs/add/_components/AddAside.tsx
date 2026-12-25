"use client";

import { useTranslations } from "next-intl";
import { Check, Circle } from "lucide-react";
import { ContextPanel } from "@/components/admin/kit/form";
import BookPreview from "../../_components/record/BookPreview";

export type AddFacts = Record<"title" | "author" | "publisher" | "year" | "category" | "ddc" | "shelf_location" | "description", string>;

/** Beside the add form: the book as typed so far, and what is still empty. */
export default function AddAside({ facts, cover, hint }: { facts: AddFacts; cover: string | null; hint: string }) {
  const t = useTranslations("adminCatalog.form");
  const checks = [
    { id: "title", ok: !!facts.title, needed: true },
    { id: "author", ok: !!facts.author, needed: true },
    { id: "publication", ok: !!facts.publisher && !!facts.year },
    { id: "category", ok: !!facts.category },
    { id: "shelf", ok: !!(facts.ddc || facts.shelf_location) },
    { id: "description", ok: !!facts.description },
  ] as const;
  const blocked = !facts.title || !facts.author;
  const state = blocked ? "needed" : checks.every((c) => c.ok) ? "complete" : "ok";
  return (
    <>
      <ContextPanel title={t("previewTitle")}>
        <BookPreview
          cover={cover}
          title={facts.title || t("previewNoTitle")}
          author={facts.author}
          category={facts.category}
          facts={[facts.publisher, facts.year].filter(Boolean).join(" · ")}
        />
      </ContextPanel>
      <ContextPanel title={t("addContextTitle")} hint={hint}>
        <p className={blocked ? "ccf-wait" : "ccf-ok"}>{t(`ready.${state}`)}</p>
        <ul className="ccf-checks">
          {checks.map((c) => {
            const Icon = c.ok ? Check : Circle;
            return (
              <li key={c.id} data-tone={c.ok ? "ok" : "needed" in c ? "wait" : "info"}>
                <Icon aria-hidden="true" />
                <span>
                  {t(`ready.${c.id}`)}
                  <span className="sr-only">: {c.ok ? t("ready.filled") : t("ready.empty")}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </ContextPanel>
    </>
  );
}
