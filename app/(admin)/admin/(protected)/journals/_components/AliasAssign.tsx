"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { addJournalAlias } from "@/app/actions/journals";
import { useToast } from "@/components/admin/kit";
import { ButtonBusy, LABEL_CLASS } from "@/components/admin/kit/form";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import { SECONDARY } from "./styles";

/**
 * "This name means …" for one unmatched journal name. The name is saved as an
 * alias through addJournalAlias, which re-runs 0148's own mapping rule, so
 * nothing here decides which articles move.
 */
export default function AliasAssign({ name, journals }: { name: string; journals: { id: string; title: string }[] }) {
  const t = useTranslations("adminJournals");
  const toast = useToast();
  const router = useRouter();
  const selectId = `alias${useId().replace(/:/g, "")}`;
  const [journalId, setJournalId] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen = journals.find((j) => j.id === journalId)?.title;

  async function add() {
    if (!journalId) return;
    setBusy(true);
    const res = await addJournalAlias(journalId, name);
    setBusy(false);
    if (!res.ok) return toast.error(t(res.error));
    toast.success(t("aliasAdded", { count: res.data.mapped }));
    router.refresh();
  }

  return (
    <div>
      <label htmlFor={selectId} className={LABEL_CLASS}>
        {t("nameMeans")}
      </label>
      <div className="flex gap-2.5">
        <div className="min-w-0 flex-1 [&_button>span]:truncate">
          <SearchableSelect
            menuClassName="adm-menu"
            id={selectId}
            name={selectId}
            options={journals.map((j) => ({ value: j.id, label: j.title }))}
            value={journalId}
            onChange={setJournalId}
            disabled={busy}
            placeholder={t("chooseJournal")}
            ariaLabel={`${t("nameMeans")}: ${chosen ?? t("chooseJournal")} (${name})`}
            chevron="down"
            searchPlaceholder={t("searchOptions")}
            searchLabel={t("searchIn", { field: t("nameMeans") })}
            noResultsText={t("noOptions")}
          />
        </div>
        <button type="button" className={SECONDARY.replace("h-12 sm:h-11", "h-11")} disabled={!journalId || busy} onClick={add}>
          {busy ? <ButtonBusy label={t("saving")} /> : t("link")}
          <span className="sr-only">: {name}</span>
        </button>
      </div>
    </div>
  );
}
