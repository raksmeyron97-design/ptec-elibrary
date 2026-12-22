// Search one journal's articles. A real GET form to the listing filtered to
// this journal, so it works before the bundle arrives or without it.
import Form from "next/form";
import { useLocale, useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { getPathname } from "@/i18n/navigation";
import { JOURNALS_PATH } from "@/lib/journals/urls";

export default function JournalSearchForm({ journalSlug }: { journalSlug: string }) {
  const t = useTranslations("journals");
  const locale = useLocale();
  return (
    <Form
      action={getPathname({ href: JOURNALS_PATH, locale })}
      prefetch={false}
      role="search"
      className="focus-shell mt-5 flex items-center rounded-lg border border-border-strong bg-bg-surface lg:mt-6"
    >
      <input type="hidden" name="journal" value={journalSlug} />
      <button
        type="submit"
        aria-label={t("searchSubmit")}
        className="focus-field inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-muted hover:text-brand lg:size-11"
      >
        <Search className="size-[18px]" aria-hidden="true" />
      </button>
      <input
        type="search"
        name="q"
        required
        aria-label={t("searchArticles")}
        placeholder={t("searchArticles")}
        autoComplete="off"
        enterKeyHint="search"
        className="h-12 min-w-0 flex-1 bg-transparent pr-3 text-base text-text-heading outline-none placeholder:text-text-muted lg:h-11 lg:text-[15px]"
      />
    </Form>
  );
}
